from typing import Optional
from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

import models
from domain.finanzas import amortizacion_de_pago, dias_de_antiguedad, total_amortizado, tramo_de_antiguedad
from dependencies import get_db, get_current_user
from services.excel_exporter import (
    generar_excel_gastos_operativos,
    generar_excel_ranking_proveedores,
    generar_excel_sabana_global,
)
from services import reportes as servicio_reportes
from constantes import (
    EstadoDocumentario,
    EstadoLevante,
    EstadoPago,
    EstadoRegistro,
    Moneda,
    StatusLlegada,
    TipoGasto,
    TramoAntiguedad,
)

router = APIRouter(prefix="/reportes", tags=["Reportes"])

@router.get("/analytics-cockpit")
def obtener_analytics_cockpit(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user)
):
    """
    Retorna los datos agregados para el Cockpit Ejecutivo de Analítica:
    1. Pipeline del Embudo Logístico (En Tránsito -> En Puerto -> En Almacén -> Con Levante).
    2. Semáforo de Tesorería: deuda pendiente por antigüedad desde la emisión (hasta 7, 8 a 30, más de 30 días) en USD y PEN.
    3. Distribución de Gastos por Etapa Operativa (Fijos vs Post vs Extraordinarios).
    """
    try:
        raw_tc = tipo_cambio_referencial.default if hasattr(tipo_cambio_referencial, "default") else tipo_cambio_referencial
        tc_ref = Decimal(str(raw_tc or "3.80"))
        if tc_ref <= Decimal("0.00"):
            tc_ref = Decimal("3.80")
    except Exception:
        tc_ref = Decimal("3.80")

    hoy = date.today()

    # --- 1. PIPELINE DEL EMBUDO LOGÍSTICO ---
    m_filtros = [models.MaestroImportacion.estado_registro == EstadoRegistro.ACTIVO]
    if id_importador:
        m_filtros.append(models.MaestroImportacion.id_importador == id_importador)
    if fecha_inicio:
        m_filtros.append(models.MaestroImportacion.created_at >= fecha_inicio)
    if fecha_fin:
        m_filtros.append(models.MaestroImportacion.created_at < fecha_fin + timedelta(days=1))

    maestros = db.query(models.MaestroImportacion).filter(*m_filtros).all()

    conteo_fisico = {estado: 0 for estado in StatusLlegada}
    con_levante = 0

    for m in maestros:
        # Control Documentario: Evaluar si ya cuenta con levante legal
        if m.estado_documentario in [EstadoDocumentario.CON_LEVANTE_PENDIENTE_INGRESO, EstadoDocumentario.ATENCION_TOTAL, EstadoDocumentario.EN_ALMACEN_PENDIENTE_OMC] or m.estado_levante == EstadoLevante.CON_LEVANTE:
            con_levante += 1

        # Control Físico: Cronómetro logístico (todos los StatusLlegada mapeados explícitamente)
        status = m.status_llegada or StatusLlegada.EN_TRANSITO
        if status in conteo_fisico:
            conteo_fisico[status] += 1

    en_transito = conteo_fisico[StatusLlegada.EN_TRANSITO]
    en_puerto = conteo_fisico[StatusLlegada.EN_PUERTO]
    en_almacen_temporal = conteo_fisico[StatusLlegada.EN_ALMACEN_TEMPORAL]
    pendiente_descarga = conteo_fisico[StatusLlegada.PENDIENTE_DESCARGA]
    retiro_programado = conteo_fisico[StatusLlegada.RETIRO_PROGRAMADO]
    en_almacen = conteo_fisico[StatusLlegada.EN_ALMACEN]
    en_almacen_temporal_y_retiro = en_almacen_temporal + pendiente_descarga + retiro_programado

    pipeline_logistico = {
        "en_transito": en_transito,
        "en_puerto": en_puerto,
        "en_almacen_temporal": en_almacen_temporal,
        "pendiente_descarga": pendiente_descarga,
        "retiro_programado": retiro_programado,
        "en_almacen_temporal_y_retiro": en_almacen_temporal_y_retiro,
        "en_almacen": en_almacen + en_almacen_temporal_y_retiro,
        "en_almacen_final": en_almacen,
        "con_levante": con_levante,
        "total_contenedores": len(maestros)
    }

    # --- 2. SEMÁFORO DE TESORERÍA & 3. DISTRIBUCIÓN DE GASTOS POR ETAPA ---
    g_query = (
        db.query(models.RegistroGasto)
        .join(models.RegistroGasto.dam)
        .join(models.DetalleDam.maestro)
        .options(
            joinedload(models.RegistroGasto.pagos),
            joinedload(models.RegistroGasto.concepto_rel)
        )
        .filter(models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO)
    )
    if id_importador:
        g_query = g_query.filter(models.MaestroImportacion.id_importador == id_importador)
    if fecha_inicio:
        g_query = g_query.filter(models.RegistroGasto.created_at >= fecha_inicio)
    if fecha_fin:
        g_query = g_query.filter(models.RegistroGasto.created_at < fecha_fin + timedelta(days=1))

    gastos = g_query.all()

    # Acumuladores del Semáforo de Deuda
    # Antigüedad de la deuda pendiente (desde la emisión del documento): una clave por TramoAntiguedad
    semaforo_usd = {**{tramo.value: Decimal("0.00") for tramo in TramoAntiguedad}, "total_deuda": Decimal("0.00")}
    semaforo_pen = {**{tramo.value: Decimal("0.00") for tramo in TramoAntiguedad}, "total_deuda": Decimal("0.00")}

    # Acumuladores de Universos de Gasto
    etapas = {
        TipoGasto.FIJO_DESPACHO: {"usd": Decimal("0.00"), "pen": Decimal("0.00")},
        TipoGasto.POST_LEVANTE: {"usd": Decimal("0.00"), "pen": Decimal("0.00")},
        TipoGasto.EXTRAORDINARIO: {"usd": Decimal("0.00"), "pen": Decimal("0.00")}
    }

    for g in gastos:
        monto_orig = Decimal(str(g.monto_original)) if g.monto_original else Decimal("0.00")
        moneda_g = g.moneda or Moneda.USD
        etapa = g.concepto_rel.tipo_gasto if (g.concepto_rel and g.concepto_rel.tipo_gasto) else TipoGasto.FIJO_DESPACHO
        if etapa not in etapas:
            etapas[etapa] = {"usd": Decimal("0.00"), "pen": Decimal("0.00")}

        # Acumular a la etapa
        if moneda_g == Moneda.USD:
            etapas[etapa]["usd"] += monto_orig
        else:
            etapas[etapa]["pen"] += monto_orig

        # Calcular saldo pendiente real
        total_pagado = total_amortizado(
            [p for p in g.pagos if p.estado_registro == EstadoRegistro.ACTIVO and p.importe], moneda_g
        )

        saldo = max(Decimal("0.00"), monto_orig - total_pagado)

        # Si hay saldo pendiente, clasificar en el semáforo de tesorería
        if saldo > Decimal("0.00") and g.estado_pago != EstadoPago.PAGADO:
            sem_target = semaforo_usd if moneda_g == Moneda.USD else semaforo_pen
            sem_target["total_deuda"] += saldo

            tramo = tramo_de_antiguedad(dias_de_antiguedad(g.fecha_emision, g.created_at, hoy))
            sem_target[tramo.value] += saldo

    # Calcular equivalentes en USD para las etapas
    distribucion_etapas = {}
    for k, v in etapas.items():
        equiv = v["usd"] + (v["pen"] / tc_ref)
        distribucion_etapas[k] = {
            "usd": float(v["usd"]),
            "pen": float(v["pen"]),
            "total_equiv_usd": round(float(equiv), 2)
        }

    return {
        "pipeline_logistico": pipeline_logistico,
        "semaforo_tesoreria": {
            "usd": {k: float(v) for k, v in semaforo_usd.items()},
            "pen": {k: float(v) for k, v in semaforo_pen.items()}
        },
        "distribucion_etapas": distribucion_etapas,
        "tipo_cambio_referencial": float(tc_ref)
    }


@router.get("/sabana-liquidaciones/exportar")
def exportar_sabana_liquidaciones(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user)
):
    """
    Genera y descarga la Sábana Consolidada de Liquidaciones de Todos los Contenedores en Excel Plano.
    """
    try:
        raw_tc = tipo_cambio_referencial.default if hasattr(tipo_cambio_referencial, "default") else tipo_cambio_referencial
        tc_ref = Decimal(str(raw_tc or "3.80"))
        if tc_ref <= Decimal("0.00"):
            tc_ref = Decimal("3.80")
    except Exception:
        tc_ref = Decimal("3.80")

    query = (
        db.query(models.RegistroGasto)
        .join(models.RegistroGasto.dam)
        .join(models.DetalleDam.maestro)
        .options(
            joinedload(models.RegistroGasto.dam).joinedload(models.DetalleDam.maestro).joinedload(models.MaestroImportacion.importador_rel),
            joinedload(models.RegistroGasto.dam).joinedload(models.DetalleDam.maestro).joinedload(models.MaestroImportacion.agente_rel),
            joinedload(models.RegistroGasto.dam).joinedload(models.DetalleDam.maestro).joinedload(models.MaestroImportacion.almacen_rel),
            joinedload(models.RegistroGasto.concepto_rel),
            joinedload(models.RegistroGasto.proveedor_rel),
            joinedload(models.RegistroGasto.tipo_doc_rel),
            joinedload(models.RegistroGasto.pagos).joinedload(models.RegistroPago.voucher_rel).joinedload(models.VoucherBancario.banco_rel)
        )
        .filter(models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO)
    )

    if id_importador:
        query = query.filter(models.MaestroImportacion.id_importador == id_importador)
    if fecha_inicio:
        query = query.filter(models.RegistroGasto.created_at >= fecha_inicio)
    if fecha_fin:
        query = query.filter(models.RegistroGasto.created_at < fecha_fin + timedelta(days=1))

    gastos = query.order_by(
        models.MaestroImportacion.numero_factura.asc(),
        models.DetalleDam.numero_de_dam.asc(),
        models.RegistroGasto.fecha_emision.asc(),
        models.RegistroGasto.id_gasto.asc()
    ).all()

    filas = []
    for g in gastos:
        dam = g.dam
        maestro = dam.maestro if dam else None
        imp = maestro.importador_rel if maestro else None
        agente = maestro.agente_rel if maestro else None
        almacen = maestro.almacen_rel if maestro else None

        monto_orig = Decimal(str(g.monto_original)) if g.monto_original else Decimal("0.00")
        moneda_g = g.moneda or Moneda.USD

        # Pagos
        total_pagado = Decimal("0.00")
        vouchers_list = []
        if g.pagos:
            for p in g.pagos:
                if p.estado_registro == EstadoRegistro.ACTIVO and p.importe:
                    imp_p = Decimal(str(p.importe))
                    total_pagado += amortizacion_de_pago(p, moneda_g)

                    v_rel = p.voucher_rel
                    banco_nom = v_rel.banco_rel.nombre if (v_rel and v_rel.banco_rel) else "Banco"
                    op_num = v_rel.numero_operacion if v_rel else "S/N"
                    vouchers_list.append(f"{banco_nom}: OP-{op_num} ({p.moneda} {float(imp_p):,.2f})")

        saldo = max(Decimal("0.00"), monto_orig - total_pagado)
        equiv_usd = monto_orig if moneda_g == Moneda.USD else (monto_orig / tc_ref)

        filas.append({
            "numero_factura": maestro.numero_factura if maestro else "-",
            "n_cont_fisico": maestro.n_cont_fisico if (maestro and maestro.n_cont_fisico) else "-",
            "documento_transporte": maestro.documento_transporte if maestro else "-",
            "importador_nombre": imp.nombre if imp else "-",
            "importador_ruc": getattr(imp, "ruc", "-") or "-",
            "agente_nombre": agente.nombre if agente else "-",
            "almacen_nombre": almacen.nombre if almacen else "-",
            "status_llegada": maestro.status_llegada if maestro else "-",
            "estado_levante": maestro.estado_levante if maestro else "-",
            "fecha_arribo": maestro.fecha_arribo if maestro else None,
            "numero_de_dam": dam.numero_de_dam if dam else "-",
            "tipo_gasto": g.concepto_rel.tipo_gasto if (g.concepto_rel and g.concepto_rel.tipo_gasto) else TipoGasto.FIJO_DESPACHO,
            "proveedor_nombre": g.proveedor_rel.nombre if g.proveedor_rel else "-",
            "proveedor_ruc": g.proveedor_rel.ruc if (g.proveedor_rel and g.proveedor_rel.ruc) else "-",
            "tipo_doc_nombre": g.tipo_doc_rel.nombre_documento if g.tipo_doc_rel else "-",
            "numero_documento": g.numero_documento or "-",
            "concepto_nombre": g.concepto_rel.nombre if g.concepto_rel else "-",
            "observaciones": g.observaciones or "-",
            "fecha_emision": g.fecha_emision if g.fecha_emision else None,
            "moneda": moneda_g,
            "monto_original": float(monto_orig),
            "total_pagado": float(total_pagado),
            "saldo_pendiente": float(saldo),
            "estado_pago": g.estado_pago or EstadoPago.PENDIENTE,
            "tipo_cambio_ref": float(tc_ref),
            "equivalente_usd": round(float(equiv_usd), 2),
            "vouchers_str": "; ".join(vouchers_list) if vouchers_list else "-"
        })

    stream, filename = generar_excel_sabana_global(filas)
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )


@router.get("/ranking-proveedores")
def obtener_ranking_proveedores(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    """Ranking de proveedores por volumen facturado, pagado y deuda pendiente."""
    tc_ref = servicio_reportes.normalizar_tc_referencial(tipo_cambio_referencial)
    return servicio_reportes.calcular_ranking_proveedores(db, fecha_inicio, fecha_fin, id_importador, tc_ref)


@router.get("/ranking-proveedores/exportar")
def exportar_ranking_proveedores(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    tc_ref = servicio_reportes.normalizar_tc_referencial(tipo_cambio_referencial)
    data = servicio_reportes.calcular_ranking_proveedores(db, fecha_inicio, fecha_fin, id_importador, tc_ref)
    stream, filename = generar_excel_ranking_proveedores(data["proveedores"], float(tc_ref))
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


@router.get("/gastos-operativos")
def obtener_gastos_operativos(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    """Control de gastos operativos por contenedor (SIN FOB ni Flete), más CFR y % operativo sobre CFR."""
    tc_ref = servicio_reportes.normalizar_tc_referencial(tipo_cambio_referencial)
    return servicio_reportes.calcular_gastos_operativos_contenedores(db, fecha_inicio, fecha_fin, id_importador, tc_ref)


@router.get("/gastos-operativos/exportar")
def exportar_gastos_operativos(
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tipo_cambio_referencial: Optional[Decimal] = Query(default=Decimal("3.80")),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    tc_ref = servicio_reportes.normalizar_tc_referencial(tipo_cambio_referencial)
    data = servicio_reportes.calcular_gastos_operativos_contenedores(db, fecha_inicio, fecha_fin, id_importador, tc_ref)
    stream, filename = generar_excel_gastos_operativos(data["contenedores"], float(tc_ref))
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


@router.get("/alertas-operativas")
def obtener_alertas_operativas(
    id_importador: Optional[int] = None,
    dias_alerta_demurrage: int = Query(default=servicio_reportes.DIAS_ALERTA_DEMURRAGE, ge=1, le=90),
    dias_critico_demurrage: int = Query(default=servicio_reportes.DIAS_CRITICO_DEMURRAGE, ge=1, le=180),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    """Alertas de contenedores con riesgo de demurrage/almacenaje y deudas vencidas (> 30 días)."""
    return servicio_reportes.calcular_alertas_operativas(
        db,
        id_importador=id_importador,
        dias_alerta_demurrage=dias_alerta_demurrage,
        dias_critico_demurrage=dias_critico_demurrage,
    )
