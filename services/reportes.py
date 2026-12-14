"""
SERVICIO DE REPORTES GERENCIALES Y ALERTAS OPERATIVAS

Concentra las consultas y cálculos agregados del módulo de Reportes usando exclusivamente
Decimal + ROUND_HALF_UP y la regla única de amortización (domain/finanzas.py):
  1. Ranking & Exposición de Proveedores Logísticos.
  2. Control de Gastos Operativos por Contenedor (SIN FOB ni Flete como indicador principal,
     con CFR y Costo Puesto Total como referencia separada).
  3. Alertas Operativas (permanencia/riesgo de demurrage y deudas vencidas > 30 días).
"""
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional

from sqlalchemy.orm import Session, joinedload, selectinload

import models
from constantes import (
    EstadoPago,
    EstadoRegistro,
    Moneda,
    StatusLlegada,
    TipoGasto,
    TramoAntiguedad,
)
from domain.finanzas import dias_de_antiguedad, total_amortizado, tramo_de_antiguedad

CENTAVO = Decimal("0.01")
CERO = Decimal("0.00")
TC_DEFECTO = Decimal("3.80")

# Umbrales de permanencia tras fecha_arribo sin ingreso a almacén propio (riesgo de demurrage/almacenaje)
DIAS_ALERTA_DEMURRAGE = 7
DIAS_CRITICO_DEMURRAGE = 15


def _r2(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


def normalizar_tc_referencial(valor) -> Decimal:
    """Convierte el tipo de cambio referencial recibido a Decimal positivo (por defecto 3.80)."""
    try:
        raw = valor.default if hasattr(valor, "default") else valor
        tc = Decimal(str(raw or TC_DEFECTO))
        return tc if tc > CERO else TC_DEFECTO
    except Exception:
        return TC_DEFECTO


def _a_usd(monto: Decimal, moneda: str, tc_ref: Decimal) -> Decimal:
    if moneda == Moneda.PEN:
        return _r2(monto / tc_ref)
    return _r2(monto)


def _pagos_activos(gasto) -> list:
    return [p for p in (gasto.pagos or []) if p.estado_registro == EstadoRegistro.ACTIVO and p.importe]


# ==============================================================================
# 1. RANKING & EXPOSICIÓN DE PROVEEDORES LOGÍSTICOS
# ==============================================================================
def calcular_ranking_proveedores(
    db: Session,
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tc_ref: Decimal = TC_DEFECTO,
) -> dict:
    """Agrupa gastos, pagos y saldo pendiente por proveedor (ordenado por exposición total equiv. USD)."""
    query = (
        db.query(models.RegistroGasto)
        .join(models.RegistroGasto.dam)
        .join(models.DetalleDam.maestro)
        .options(
            joinedload(models.RegistroGasto.proveedor_rel),
            selectinload(models.RegistroGasto.pagos),
        )
        .filter(models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO)
    )
    if id_importador:
        query = query.filter(models.MaestroImportacion.id_importador == id_importador)
    if fecha_inicio:
        query = query.filter(models.RegistroGasto.created_at >= fecha_inicio)
    if fecha_fin:
        query = query.filter(models.RegistroGasto.created_at < fecha_fin + timedelta(days=1))

    gastos = query.all()
    agrupado: dict[int, dict] = {}

    for g in gastos:
        prov = g.proveedor_rel
        clave = prov.id_proveedor if prov else 0
        if clave not in agrupado:
            agrupado[clave] = {
                "id_proveedor": prov.id_proveedor if prov else None,
                "nombre": prov.nombre if prov else "Sin proveedor asignado",
                "ruc": (prov.ruc or "-") if prov else "-",
                "categoria": (prov.categoria or "-") if prov else "-",
                "cantidad_gastos": 0,
                "total_usd": CERO,
                "total_pen": CERO,
                "pagado_usd": CERO,
                "pagado_pen": CERO,
                "pendiente_usd": CERO,
                "pendiente_pen": CERO,
            }

        bucket = agrupado[clave]
        moneda_g = g.moneda or Moneda.USD
        monto = _r2(Decimal(str(g.monto_original or 0)))
        pagado = total_amortizado(_pagos_activos(g), moneda_g)
        pagado_efectivo = min(monto, pagado)
        pendiente = CERO if g.estado_pago == EstadoPago.PAGADO else max(CERO, _r2(monto - pagado))

        bucket["cantidad_gastos"] += 1
        if moneda_g == Moneda.PEN:
            bucket["total_pen"] += monto
            bucket["pagado_pen"] += pagado_efectivo
            bucket["pendiente_pen"] += pendiente
        else:
            bucket["total_usd"] += monto
            bucket["pagado_usd"] += pagado_efectivo
            bucket["pendiente_usd"] += pendiente

    filas = []
    suma_total_usd = CERO
    suma_deuda_usd = CERO
    for b in agrupado.values():
        total_equiv = _r2(b["total_usd"] + _a_usd(b["total_pen"], Moneda.PEN, tc_ref))
        pagado_equiv = _r2(b["pagado_usd"] + _a_usd(b["pagado_pen"], Moneda.PEN, tc_ref))
        pendiente_equiv = _r2(b["pendiente_usd"] + _a_usd(b["pendiente_pen"], Moneda.PEN, tc_ref))
        pct_pagado = _r2((pagado_equiv / total_equiv) * Decimal("100")) if total_equiv > CERO else CERO

        suma_total_usd += total_equiv
        suma_deuda_usd += pendiente_equiv

        filas.append({
            "id_proveedor": b["id_proveedor"],
            "nombre": b["nombre"],
            "ruc": b["ruc"],
            "categoria": b["categoria"],
            "cantidad_gastos": b["cantidad_gastos"],
            "total_usd": float(_r2(b["total_usd"])),
            "total_pen": float(_r2(b["total_pen"])),
            "total_equiv_usd": float(total_equiv),
            "pagado_equiv_usd": float(pagado_equiv),
            "pendiente_usd": float(_r2(b["pendiente_usd"])),
            "pendiente_pen": float(_r2(b["pendiente_pen"])),
            "pendiente_equiv_usd": float(pendiente_equiv),
            "porcentaje_pagado": float(min(Decimal("100.00"), pct_pagado)),
        })

    filas.sort(key=lambda r: (-r["total_equiv_usd"], -r["pendiente_equiv_usd"], r["nombre"]))
    return {
        "tipo_cambio_referencial": float(tc_ref),
        "resumen": {
            "total_proveedores": len(filas),
            "total_facturado_equiv_usd": float(_r2(suma_total_usd)),
            "total_pendiente_equiv_usd": float(_r2(suma_deuda_usd)),
        },
        "proveedores": filas,
    }


# ==============================================================================
# 2. CONTROL DE GASTOS OPERATIVOS POR CONTENEDOR (SIN FOB NI FLETE)
# ==============================================================================
def calcular_gastos_operativos_contenedores(
    db: Session,
    fecha_inicio: Optional[date] = None,
    fecha_fin: Optional[date] = None,
    id_importador: Optional[int] = None,
    tc_ref: Decimal = TC_DEFECTO,
) -> dict:
    """
    Calcula por cada contenedor sus GASTOS OPERATIVOS reales (Fijos Despacho + Post-Levante +
    Extraordinarios), estrictamente SIN incluir FOB ni Flete, y muestra aparte el CFR y el
    ratio % Operativo / CFR para detectar desvíos de nacionalización.
    """
    query = (
        db.query(models.MaestroImportacion)
        .options(
            joinedload(models.MaestroImportacion.importador_rel),
            joinedload(models.MaestroImportacion.almacen_rel),
            selectinload(models.MaestroImportacion.dams)
            .selectinload(models.DetalleDam.gastos)
            .joinedload(models.RegistroGasto.concepto_rel),
            selectinload(models.MaestroImportacion.dams)
            .selectinload(models.DetalleDam.gastos)
            .selectinload(models.RegistroGasto.pagos),
        )
        .filter(models.MaestroImportacion.estado_registro == EstadoRegistro.ACTIVO)
    )
    if id_importador:
        query = query.filter(models.MaestroImportacion.id_importador == id_importador)
    if fecha_inicio:
        query = query.filter(models.MaestroImportacion.created_at >= fecha_inicio)
    if fecha_fin:
        query = query.filter(models.MaestroImportacion.created_at < fecha_fin + timedelta(days=1))

    maestros = query.order_by(models.MaestroImportacion.created_at.desc(), models.MaestroImportacion.id_maestro.desc()).all()

    contenedores = []
    suma_cfr = CERO
    suma_operativos = CERO
    suma_fijos = CERO
    suma_post = CERO
    suma_extra = CERO
    suma_pendiente = CERO

    for m in maestros:
        fob = _r2(Decimal(str(m.fob_usd))) if m.fob_usd is not None else CERO
        flete = _r2(Decimal(str(m.flete_usd))) if m.flete_usd is not None else CERO
        cfr = _r2(Decimal(str(m.cfr_usd))) if m.cfr_usd is not None else _r2(fob + flete)

        fijos_usd = CERO
        post_usd = CERO
        extra_usd = CERO
        nativo_usd = CERO
        nativo_pen = CERO
        pendiente_equiv = CERO
        cant_gastos = 0

        for dam in (m.dams or []):
            for g in (dam.gastos or []):
                if g.estado_registro != EstadoRegistro.ACTIVO:
                    continue
                cant_gastos += 1
                moneda_g = g.moneda or Moneda.USD
                monto = _r2(Decimal(str(g.monto_original or 0)))
                equiv = _a_usd(monto, moneda_g, tc_ref)

                if moneda_g == Moneda.PEN:
                    nativo_pen += monto
                else:
                    nativo_usd += monto

                etapa = g.concepto_rel.tipo_gasto if (g.concepto_rel and g.concepto_rel.tipo_gasto) else TipoGasto.FIJO_DESPACHO
                if etapa == TipoGasto.POST_LEVANTE:
                    post_usd += equiv
                elif etapa == TipoGasto.EXTRAORDINARIO:
                    extra_usd += equiv
                else:
                    fijos_usd += equiv

                if g.estado_pago != EstadoPago.PAGADO:
                    pagado = total_amortizado(_pagos_activos(g), moneda_g)
                    saldo = max(CERO, _r2(monto - pagado))
                    pendiente_equiv += _a_usd(saldo, moneda_g, tc_ref)

        total_operativos = _r2(fijos_usd + post_usd + extra_usd)
        costo_puesto_total = _r2(cfr + total_operativos)
        pct_op_cfr = _r2((total_operativos / cfr) * Decimal("100")) if cfr > CERO else None
        pct_extra = _r2((extra_usd / total_operativos) * Decimal("100")) if total_operativos > CERO else CERO

        suma_cfr += cfr
        suma_operativos += total_operativos
        suma_fijos += fijos_usd
        suma_post += post_usd
        suma_extra += extra_usd
        suma_pendiente += pendiente_equiv

        contenedores.append({
            "id_maestro": m.id_maestro,
            "numero_factura": m.numero_factura,
            "n_cont_fisico": m.n_cont_fisico or "-",
            "importador_nombre": m.importador_rel.nombre if m.importador_rel else "-",
            "almacen_nombre": m.almacen_rel.nombre if m.almacen_rel else "-",
            "status_llegada": m.status_llegada or StatusLlegada.EN_TRANSITO,
            "estado_documentario": m.estado_documentario,
            "fecha_arribo": m.fecha_arribo.isoformat() if m.fecha_arribo else None,
            "cantidad_gastos": cant_gastos,
            # Gastos operativos (SIN FOB ni Flete)
            "fijos_despacho_usd": float(_r2(fijos_usd)),
            "post_levante_usd": float(_r2(post_usd)),
            "extraordinarios_usd": float(_r2(extra_usd)),
            "total_gastos_operativos_usd": float(total_operativos),
            "operativos_nativo_usd": float(_r2(nativo_usd)),
            "operativos_nativo_pen": float(_r2(nativo_pen)),
            "pendiente_operativo_usd": float(_r2(pendiente_equiv)),
            "porcentaje_extraordinarios": float(pct_extra),
            # Referencia comercial separada (FOB / Flete / CFR) y Costo Puesto Total
            "fob_usd": float(fob),
            "flete_usd": float(flete),
            "cfr_usd": float(cfr),
            "porcentaje_operativo_sobre_cfr": float(pct_op_cfr) if pct_op_cfr is not None else None,
            "costo_puesto_total_usd": float(costo_puesto_total),
        })

    pct_global_cfr = _r2((suma_operativos / suma_cfr) * Decimal("100")) if suma_cfr > CERO else None
    pct_global_extra = _r2((suma_extra / suma_operativos) * Decimal("100")) if suma_operativos > CERO else CERO

    return {
        "tipo_cambio_referencial": float(tc_ref),
        "resumen": {
            "total_contenedores": len(contenedores),
            "suma_gastos_operativos_usd": float(_r2(suma_operativos)),
            "suma_fijos_despacho_usd": float(_r2(suma_fijos)),
            "suma_post_levante_usd": float(_r2(suma_post)),
            "suma_extraordinarios_usd": float(_r2(suma_extra)),
            "suma_pendiente_operativo_usd": float(_r2(suma_pendiente)),
            "suma_cfr_usd": float(_r2(suma_cfr)),
            "porcentaje_operativo_sobre_cfr": float(pct_global_cfr) if pct_global_cfr is not None else None,
            "porcentaje_extraordinarios": float(pct_global_extra),
        },
        "contenedores": contenedores,
    }


# ==============================================================================
# 3. ALERTAS OPERATIVAS (DEMURRAGE / PERMANENCIA + DEUDAS VENCIDAS > 30 DÍAS)
# ==============================================================================
def calcular_alertas_operativas(
    db: Session,
    id_importador: Optional[int] = None,
    dias_alerta_demurrage: int = DIAS_ALERTA_DEMURRAGE,
    dias_critico_demurrage: int = DIAS_CRITICO_DEMURRAGE,
    hoy: Optional[date] = None,
) -> dict:
    """
    Detecta dos focos de riesgo operativo/financiero en tiempo real:
    - Contenedores ya arribados que llevan >= dias_alerta_demurrage días sin ingresar a almacén final.
    - Obligaciones pendientes con más de 30 días de antigüedad (tramo MAS_DE_30_DIAS).
    """
    fecha_ref = hoy or date.today()

    # A) Contenedores en riesgo de sobrestadía / almacenaje prolongado
    m_query = (
        db.query(models.MaestroImportacion)
        .options(
            joinedload(models.MaestroImportacion.importador_rel),
            joinedload(models.MaestroImportacion.almacen_rel),
        )
        .filter(
            models.MaestroImportacion.estado_registro == EstadoRegistro.ACTIVO,
            models.MaestroImportacion.fecha_arribo.isnot(None),
            models.MaestroImportacion.status_llegada != StatusLlegada.EN_ALMACEN,
        )
    )
    if id_importador:
        m_query = m_query.filter(models.MaestroImportacion.id_importador == id_importador)

    alertas_demurrage = []
    criticas_demurrage = 0
    for m in m_query.all():
        dias = (fecha_ref - m.fecha_arribo).days
        if dias < dias_alerta_demurrage:
            continue
        es_critica = dias >= dias_critico_demurrage
        if es_critica:
            criticas_demurrage += 1
        alertas_demurrage.append({
            "id_maestro": m.id_maestro,
            "numero_factura": m.numero_factura,
            "n_cont_fisico": m.n_cont_fisico or "-",
            "importador_nombre": m.importador_rel.nombre if m.importador_rel else "-",
            "almacen_nombre": m.almacen_rel.nombre if m.almacen_rel else "-",
            "status_llegada": m.status_llegada or StatusLlegada.EN_TRANSITO,
            "estado_documentario": m.estado_documentario,
            "fecha_arribo": m.fecha_arribo.isoformat(),
            "dias_desde_arribo": dias,
            "severidad": "CRITICA" if es_critica else "ADVERTENCIA",
        })
    alertas_demurrage.sort(key=lambda a: (-a["dias_desde_arribo"], a["numero_factura"]))

    # B) Deudas pendientes con más de 30 días desde emisión (o registro)
    g_query = (
        db.query(models.RegistroGasto)
        .join(models.RegistroGasto.dam)
        .join(models.DetalleDam.maestro)
        .options(
            joinedload(models.RegistroGasto.dam)
            .joinedload(models.DetalleDam.maestro)
            .joinedload(models.MaestroImportacion.importador_rel),
            joinedload(models.RegistroGasto.proveedor_rel),
            joinedload(models.RegistroGasto.concepto_rel),
            selectinload(models.RegistroGasto.pagos),
        )
        .filter(
            models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO,
            models.RegistroGasto.estado_pago != EstadoPago.PAGADO,
        )
    )
    if id_importador:
        g_query = g_query.filter(models.MaestroImportacion.id_importador == id_importador)

    deudas_vencidas = []
    deuda_usd = CERO
    deuda_pen = CERO
    for g in g_query.all():
        moneda_g = g.moneda or Moneda.USD
        monto = _r2(Decimal(str(g.monto_original or 0)))
        pagado = total_amortizado(_pagos_activos(g), moneda_g)
        saldo = max(CERO, _r2(monto - pagado))
        if saldo <= CERO:
            continue

        dias = dias_de_antiguedad(g.fecha_emision, g.created_at, fecha_ref)
        if tramo_de_antiguedad(dias) != TramoAntiguedad.MAS_DE_30_DIAS:
            continue

        if moneda_g == Moneda.PEN:
            deuda_pen += saldo
        else:
            deuda_usd += saldo

        dam = g.dam
        maestro = dam.maestro if dam else None
        deudas_vencidas.append({
            "id_gasto": g.id_gasto,
            "dias_antiguedad": dias,
            "maestro_factura": maestro.numero_factura if maestro else "-",
            "dam_numero": dam.numero_de_dam if dam else "-",
            "importador_nombre": (maestro.importador_rel.nombre if (maestro and maestro.importador_rel) else "-"),
            "proveedor_nombre": g.proveedor_rel.nombre if g.proveedor_rel else "-",
            "concepto_nombre": g.concepto_rel.nombre if g.concepto_rel else "-",
            "numero_documento": g.numero_documento or "-",
            "fecha_emision": g.fecha_emision.isoformat() if g.fecha_emision else None,
            "moneda": moneda_g,
            "saldo_pendiente": float(saldo),
        })
    deudas_vencidas.sort(key=lambda d: (-d["dias_antiguedad"], -d["saldo_pendiente"]))

    return {
        "umbrales": {
            "dias_alerta_demurrage": dias_alerta_demurrage,
            "dias_critico_demurrage": dias_critico_demurrage,
            "dias_deuda_vencida": 31,
        },
        "resumen": {
            "total_alertas": len(alertas_demurrage) + len(deudas_vencidas),
            "total_demurrage": len(alertas_demurrage),
            "total_demurrage_criticas": criticas_demurrage,
            "total_deudas_vencidas": len(deudas_vencidas),
            "deuda_vencida_usd": float(_r2(deuda_usd)),
            "deuda_vencida_pen": float(_r2(deuda_pen)),
        },
        "riesgo_demurrage": alertas_demurrage,
        "deudas_vencidas": deudas_vencidas,
    }
