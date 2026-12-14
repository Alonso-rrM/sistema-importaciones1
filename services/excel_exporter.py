import io
import secrets
import time
from datetime import date, datetime
from decimal import Decimal
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from domain.finanzas import dias_de_antiguedad, saldo_de_gasto, total_amortizado
from constantes import EstadoPago, EstadoRegistro, Moneda, TipoGasto, TipoValor

# Generador de tickets correlativos únicos sin fecha para nombres de archivos
def generar_ticket_reporte(prefijo: str = "REP") -> str:
    """
    Genera un identificador único numérico de 5 dígitos (ej: REP-48291)
    evitando el uso de fechas para no confundir al usuario en descargas recurrentes.
    """
    semilla = int(time.time() * 100) % 90000 + 10000
    sub = secrets.randbelow(90) + 10
    return f"{prefijo}-{semilla}{sub}"

# En .xlsx, openpyxl solo convierte en fórmula el texto que empieza con '='. (Los prefijos +, -, @ son
# peligrosos en CSV, pero aquí se guardan como texto; además "-" es el marcador de celda vacía del ERP.)
_PREFIJOS_FORMULA = ("=",)


def neutralizar_formula(valor):
    """
    Evita la inyección de fórmulas (CSV/Excel injection): openpyxl interpreta como fórmula todo texto
    que empieza con '='. Un usuario podría guardar en 'observaciones' algo como =HYPERLINK(...) que se
    ejecutaría al abrir la sábana. Se antepone un apóstrofo para que Excel lo trate como texto literal.
    """
    if isinstance(valor, str) and valor and valor[0] in _PREFIJOS_FORMULA:
        return "'" + valor
    return valor


def aplicar_estilos_profesionales(ws, columnas, datos, formatos=None, alineaciones=None):
    """
    Aplica una plantilla visual moderna y corporativa a la hoja de cálculo:
    - Cabeceras Slate Dark con texto blanco en negrita
    - Bordes sutiles y filas con sombreado alterno para máxima legibilidad
    - Formato de celdas según tipo (Moneda, Fecha, Texto)
    - Auto-ajuste de ancho de columnas y congelamiento de la fila de cabecera
    - Autofiltros nativos de Excel activados
    """
    # 1. Estilos de cabecera
    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    header_border = Border(
        bottom=Side(style="medium", color="0F172A"),
        top=Side(style="thin", color="334155"),
        left=Side(style="thin", color="334155"),
        right=Side(style="thin", color="334155")
    )

    # 2. Estilos de datos
    cell_font = Font(name="Calibri", size=10, color="0F172A")
    even_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    odd_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    thin_border = Border(
        bottom=Side(style="thin", color="E2E8F0"),
        top=Side(style="thin", color="E2E8F0"),
        left=Side(style="thin", color="E2E8F0"),
        right=Side(style="thin", color="E2E8F0")
    )

    # 3. Escribir cabecera
    ws.append(columnas)
    ws.row_dimensions[1].height = 26

    for col_num, _ in enumerate(columnas, 1):
        cell = ws.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=False)

    # 4. Escribir filas de datos (saneadas contra inyección de fórmulas)
    for row_idx, fila in enumerate(datos, start=2):
        fila = [neutralizar_formula(v) for v in fila]
        ws.append(fila)
        ws.row_dimensions[row_idx].height = 20
        fill_actual = even_fill if row_idx % 2 == 0 else odd_fill

        for col_idx, valor in enumerate(fila, start=1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.font = cell_font
            cell.fill = fill_actual
            cell.border = thin_border

            # Alineación
            h_align = "left"
            if alineaciones and col_idx - 1 < len(alineaciones):
                h_align = alineaciones[col_idx - 1]
            elif isinstance(valor, (int, float, Decimal)):
                h_align = "right"
            elif isinstance(valor, (date, datetime)):
                h_align = "center"

            cell.alignment = Alignment(horizontal=h_align, vertical="center")

            # Formato numérico
            if formatos and col_idx - 1 < len(formatos) and formatos[col_idx - 1]:
                cell.number_format = formatos[col_idx - 1]
            elif isinstance(valor, (date, datetime)):
                cell.number_format = "yyyy-mm-dd"
            elif isinstance(valor, (int, float, Decimal)):
                cell.number_format = "#,##0.00"

    # 5. Autofiltros y congelar fila superior
    if len(datos) > 0:
        ws.auto_filter.ref = ws.dimensions
    ws.freeze_panes = "A2"

    # 6. Auto-ajuste de ancho de columnas
    for col in ws.columns:
        col_letter = get_column_letter(col[0].column)
        max_len = 0
        for cell in col:
            val_str = ""
            if cell.value is not None:
                if isinstance(cell.value, (date, datetime)):
                    val_str = "YYYY-MM-DD"
                elif isinstance(cell.value, (int, float, Decimal)):
                    val_str = f"{cell.value:,.2f}"
                else:
                    val_str = str(cell.value)
            if len(val_str) > max_len:
                max_len = len(val_str)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 12)


def generar_excel_maestros(maestros) -> tuple[io.BytesIO, str]:
    """Genera el reporte en Excel de Expedientes Logísticos."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Expedientes_Logistica"
    ws.views.sheetView[0].showGridLines = True

    columnas = [
        "ID",
        "Factura Comercial",
        "Contenedor Físico",
        "Doc. Transporte (B/L)",
        "Importador",
        "Proveedor Extranjero",
        "Agente de Aduana",
        "Almacén Aduanero",
        "Fecha Embarque",
        "Fecha Arribo",
        "Status Llegada",
        "Estado Levante",
        "Tipo de Valor",
        "Venta Sucesiva",
        "FOB (USD)",
        "Flete (USD)",
        "CFR (USD)"
    ]

    alineaciones = [
        "center", "center", "center", "center", "left", "left", "left", "left",
        "center", "center", "center", "center", "center", "center",
        "right", "right", "right"
    ]

    formatos = [
        "0", "@", "@", "@", "@", "@", "@", "@",
        "yyyy-mm-dd", "yyyy-mm-dd", "@", "@", "@", "@",
        "$#,##0.00", "$#,##0.00", "$#,##0.00"
    ]

    datos = []
    for m in maestros:
        datos.append([
            m.id_maestro,
            m.numero_factura or "-",
            m.n_cont_fisico or "-",
            m.documento_transporte or "-",
            m.importador_rel.nombre if m.importador_rel else "-",
            m.proveedor_rel.nombre if m.proveedor_rel else "-",
            m.agente_rel.nombre if m.agente_rel else "-",
            m.almacen_rel.nombre if m.almacen_rel else "-",
            m.fecha_embarque if m.fecha_embarque else None,
            m.fecha_arribo if m.fecha_arribo else None,
            m.status_llegada or "-",
            m.estado_levante or "-",
            m.tipo_valor or TipoValor.DEFINITIVO,
            m.venta_sucesiva or "NO",
            float(m.fob_usd) if m.fob_usd is not None else 0.00,
            float(m.flete_usd) if m.flete_usd is not None else 0.00,
            float(m.cfr_usd) if m.cfr_usd is not None else 0.00,
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    
    ticket = generar_ticket_reporte("REP")
    filename = f"Reporte_Logistica_{ticket}.xlsx"
    return stream, filename


def generar_excel_dams(dams) -> tuple[io.BytesIO, str]:
    """Genera el reporte en Excel de Declaraciones DAMs."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Declaraciones_DAMs"
    ws.views.sheetView[0].showGridLines = True

    columnas = [
        "ID DAM",
        "N° de DAM",
        "Serie",
        "Factura Comercial",
        "Contenedor Físico",
        "Importador",
        "Canal de Control",
        "Aforo Realizado",
        "Tipo de Valor",
        "Monto Prov. (USD)",
        "Levante Contenedor",
        "Fecha Registro"
    ]

    alineaciones = [
        "center", "center", "center", "center", "center", "left",
        "center", "center", "center", "right", "center", "center"
    ]

    formatos = [
        "0", "@", "@", "@", "@", "@",
        "@", "@", "@", "$#,##0.00", "@", "yyyy-mm-dd hh:mm"
    ]

    datos = []
    for d in dams:
        m = d.maestro
        datos.append([
            d.id_dam,
            d.numero_de_dam or "-",
            d.serie or "-",
            m.numero_factura if m else "-",
            m.n_cont_fisico if m and m.n_cont_fisico else "-",
            m.importador_rel.nombre if m and m.importador_rel else "-",
            d.canal_control or "-",
            "SÍ" if d.aforo_realizado else "NO",
            m.tipo_valor if m and m.tipo_valor else TipoValor.DEFINITIVO,
            float(d.monto_valor_provisional_usd) if d.monto_valor_provisional_usd is not None else 0.00,
            m.estado_levante if m and m.estado_levante else "-",
            d.created_at if d.created_at else None
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    
    ticket = generar_ticket_reporte("REP")
    filename = f"Reporte_Dams_{ticket}.xlsx"
    return stream, filename


def generar_excel_gastos(gastos) -> tuple[io.BytesIO, str]:
    """
    Genera el reporte en Excel de Gastos y Cuentas por Pagar.
    Ordenado jerárquicamente por Factura, DAM, Fecha de emisión e ID de Gasto.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Gastos_Operativos"
    ws.views.sheetView[0].showGridLines = True

    columnas = [
        "ID Gasto",
        "Factura Comercial",
        "Contenedor Físico",
        "N° DAM",
        "Importador",
        "N° Documento Gasto",
        "Tipo Documento",
        "Concepto de Pago",
        "Observaciones del Gasto",
        "Etapa / Tipo Gasto",
        "Proveedor / Beneficiario",
        "RUC Proveedor",
        "Moneda",
        "Monto Original",
        "Total Pagado",
        "Saldo Pendiente",
        "Estado Pago",
        "Fecha Emisión Doc.",
        "Antigüedad de la deuda"
    ]

    alineaciones = [
        "center", "center", "center", "center", "left", "center",
        "center", "left", "left", "center", "left", "center", "center",
        "right", "right", "right", "center", "center", "center"
    ]

    formatos = [
        "0", "@", "@", "@", "@", "@",
        "@", "@", "@", "@", "@", "@", "@",
        "#,##0.00", "#,##0.00", "#,##0.00", "@", "yyyy-mm-dd", "@"
    ]

    hoy = date.today()
    datos = []

    for g in gastos:
        dam = g.dam
        maestro = dam.maestro if dam else None
        importador = maestro.importador_rel if maestro else None
        proveedor = g.proveedor_rel
        concepto = g.concepto_rel
        tipo_doc = g.tipo_doc_rel

        # Cálculo de amortizaciones activas
        # Regla única (domain/finanzas.py): cada pago se convierte a la moneda del gasto y se redondea por separado
        pagos_activos = [p for p in (g.pagos or []) if p.estado_registro == EstadoRegistro.ACTIVO and p.importe]
        total_pagado = total_amortizado(pagos_activos, g.moneda)
        monto_orig = Decimal(str(g.monto_original)) if g.monto_original is not None else Decimal("0.00")
        saldo = saldo_de_gasto(monto_orig, pagos_activos, g.moneda)

        # Antigüedad de la deuda: días desde la emisión del documento (o desde el registro si no se indicó)
        if g.estado_pago == EstadoPago.PAGADO:
            situacion = "LIQUIDADO"
        else:
            situacion = f"{dias_de_antiguedad(g.fecha_emision, g.created_at, hoy)} días"

        datos.append([
            g.id_gasto,
            maestro.numero_factura if maestro else "-",
            maestro.n_cont_fisico if maestro and maestro.n_cont_fisico else "-",
            dam.numero_de_dam if dam else "-",
            importador.nombre if importador else "-",
            g.numero_documento or "-",
            tipo_doc.nombre_documento if tipo_doc else "-",
            concepto.nombre if concepto else "-",
            g.observaciones or "-",
            concepto.tipo_gasto if concepto and concepto.tipo_gasto else TipoGasto.FIJO_DESPACHO,
            proveedor.nombre if proveedor else "-",
            proveedor.ruc if proveedor and proveedor.ruc else "-",
            g.moneda or Moneda.USD,
            float(monto_orig),
            float(total_pagado),
            float(saldo),
            g.estado_pago or EstadoPago.PENDIENTE,
            g.fecha_emision if g.fecha_emision else None,
            situacion
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    
    ticket = generar_ticket_reporte("REP")
    filename = f"Reporte_Gastos_{ticket}.xlsx"
    return stream, filename


def generar_excel_liquidacion_contenedor(liq_data: dict) -> tuple[io.BytesIO, str]:
    """
    Genera un Excel en Formato Tabular Plano (Tidy Data) de la liquidación de un contenedor.
    Diseñado específicamente para que los usuarios puedan crear Tablas Dinámicas inmediatamente:
    - 1 fila = 1 registro de gasto continuo.
    - CERO celdas combinadas y CERO filas vacías intermedias.
    - Metadatos completos repetidos en cada fila (Factura, Contenedor, Etapa, DAM).
    - Columnas bimonetarias con Tipo de Cambio y Equivalente en USD.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Liquidacion_Plana"
    ws.views.sheetView[0].showGridLines = True

    columnas = [
        "Factura Comercial",
        "Contenedor Físico",
        "Doc. Transporte (B/L)",
        "N° DAM",
        "Etapa de Gasto",
        "Proveedor",
        "RUC Proveedor",
        "Tipo Documento",
        "N° Documento Gasto",
        "Concepto de Gasto",
        "Fecha Emisión Doc.",
        "Moneda",
        "Monto Original",
        "Total Pagado",
        "Saldo Pendiente",
        "Estado Pago",
        "TC Referencial",
        "Equivalente USD",
        "Vouchers / Pagos"
    ]

    alineaciones = [
        "center", "center", "center", "center", "center",
        "left", "center", "center", "center", "left",
        "center", "center", "right", "right", "right",
        "center", "right", "right", "left"
    ]

    formatos = [
        "@", "@", "@", "@", "@",
        "@", "@", "@", "@", "@",
        "yyyy-mm-dd", "@", "#,##0.00", "#,##0.00", "#,##0.00",
        "@", "0.000", "$#,##0.00", "@"
    ]

    datos = []
    factura = liq_data.get("numero_factura") or "-"
    contenedor = liq_data.get("n_cont_fisico") or "-"
    bl = liq_data.get("documento_transporte") or "-"
    tc_global = liq_data.get("tipo_cambio_referencial") or 3.80

    for g in liq_data.get("gastos", []):
        vouchers_str = "-"
        if g.get("pagos_detalle"):
            vouchers_str = "; ".join(
                f"{p.get('banco', 'Banco')}: OP-{p.get('numero_operacion', 'S/N')} ({p.get('moneda', '')} {float(p.get('importe', 0)):,.2f})"
                for p in g["pagos_detalle"]
            )

        datos.append([
            factura,
            contenedor,
            bl,
            g.get("numero_de_dam") or "-",
            g.get("tipo_gasto") or TipoGasto.FIJO_DESPACHO,
            g.get("proveedor_nombre") or "-",
            g.get("proveedor_ruc") or "-",
            g.get("tipo_doc_nombre") or "-",
            g.get("numero_documento") or "-",
            g.get("concepto_nombre") or "-",
            g.get("fecha_emision") if g.get("fecha_emision") else None,
            g.get("moneda") or Moneda.USD,
            float(g.get("monto_original") or 0.0),
            float(g.get("total_pagado") or 0.0),
            float(g.get("saldo_pendiente") or 0.0),
            g.get("estado_pago") or EstadoPago.PENDIENTE,
            float(g.get("tipo_cambio_ref") or tc_global),
            float(g.get("equivalente_usd") or 0.0),
            vouchers_str
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)

    identificador = contenedor if contenedor and contenedor != "-" else factura
    clean_id = "".join(c for c in identificador if c.isalnum() or c in ("-", "_"))
    ticket = generar_ticket_reporte("REP")
    filename = f"Liquidacion_Gastos_{clean_id}_{ticket}.xlsx"
    return stream, filename


def generar_excel_sabana_global(filas_sabana: list[dict]) -> tuple[io.BytesIO, str]:
    """
    Genera el archivo Maestro Consolidado (Sábana Global) de todos los contenedores y sus gastos.
    Diseñado específicamente para el área de finanzas/contabilidad para construir Tablas Dinámicas:
    - 1 fila continua por cada gasto registrado en cualquier contenedor.
    - CERO celdas combinadas y CERO filas intermedias vacías.
    - Metadatos de la importación y del gasto completos en cada línea.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sabana_Liquidaciones"
    ws.views.sheetView[0].showGridLines = True

    columnas = [
        "Factura Comercial",
        "Contenedor Físico",
        "Doc. Transporte (B/L)",
        "Importador",
        "RUC Importador",
        "Agente Aduana",
        "Almacén Aduanero",
        "Status Llegada",
        "Estado Levante",
        "Fecha Arribo",
        "N° DAM",
        "Etapa de Gasto",
        "Proveedor",
        "RUC Proveedor",
        "Tipo Documento",
        "N° Documento Gasto",
        "Concepto de Gasto",
        "Observaciones del Gasto",
        "Fecha Emisión Doc.",
        "Moneda",
        "Monto Original",
        "Total Pagado",
        "Saldo Pendiente",
        "Estado Pago",
        "TC Referencial",
        "Equivalente USD",
        "Vouchers / Pagos"
    ]

    alineaciones = [
        "center", "center", "center", "left", "center",
        "left", "left", "center", "center", "center",
        "center", "center", "left", "center", "center",
        "center", "left", "left", "center", "center",
        "right", "right", "right", "center", "right", "right", "left"
    ]

    formatos = [
        "@", "@", "@", "@", "@",
        "@", "@", "@", "@", "yyyy-mm-dd",
        "@", "@", "@", "@", "@",
        "@", "@", "@", "yyyy-mm-dd", "@",
        "#,##0.00", "#,##0.00", "#,##0.00", "@", "0.000", "$#,##0.00", "@"
    ]

    datos = []
    for f in filas_sabana:
        datos.append([
            f.get("numero_factura") or "-",
            f.get("n_cont_fisico") or "-",
            f.get("documento_transporte") or "-",
            f.get("importador_nombre") or "-",
            f.get("importador_ruc") or "-",
            f.get("agente_nombre") or "-",
            f.get("almacen_nombre") or "-",
            f.get("status_llegada") or "-",
            f.get("estado_levante") or "-",
            f.get("fecha_arribo") if f.get("fecha_arribo") else None,
            f.get("numero_de_dam") or "-",
            f.get("tipo_gasto") or TipoGasto.FIJO_DESPACHO,
            f.get("proveedor_nombre") or "-",
            f.get("proveedor_ruc") or "-",
            f.get("tipo_doc_nombre") or "-",
            f.get("numero_documento") or "-",
            f.get("concepto_nombre") or "-",
            f.get("observaciones") or "-",
            f.get("fecha_emision") if f.get("fecha_emision") else None,
            f.get("moneda") or Moneda.USD,
            float(f.get("monto_original") or 0.0),
            float(f.get("total_pagado") or 0.0),
            float(f.get("saldo_pendiente") or 0.0),
            f.get("estado_pago") or EstadoPago.PENDIENTE,
            float(f.get("tipo_cambio_ref") or 3.80),
            float(f.get("equivalente_usd") or 0.0),
            f.get("vouchers_str") or "-"
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)

    ticket = generar_ticket_reporte("REP")
    filename = f"Sabana_Consolidada_Liquidaciones_{ticket}.xlsx"
    return stream, filename


def generar_excel_gastos_operativos(contenedores: list[dict], tc_ref: float) -> tuple[io.BytesIO, str]:
    """Exporta el Control de Gastos Operativos por Contenedor (sin FOB ni Flete como columna central)."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Gastos Operativos"

    columnas = [
        "FACTURA / EXPEDIENTE", "N° CONTENEDOR", "IMPORTADOR", "ALMACÉN", "UBICACIÓN FÍSICA",
        "ESTADO DOC.", "FECHA ARRIBO", "N° GASTOS",
        "FIJOS DESPACHO (USD EQ.)", "POST-LEVANTE (USD EQ.)", "EXTRAORDINARIOS (USD EQ.)",
        "TOTAL GASTOS OPERATIVOS (SIN FOB/FLETE) USD",
        "OPERATIVOS NATIVO USD", "OPERATIVOS NATIVO PEN", "PENDIENTE PAGO (USD EQ.)",
        "% EXTRAORDINARIOS", "T.C. REF.",
        "FOB (USD)", "FLETE (USD)", "CFR (FOB + FLETE) USD",
        "% OPERATIVO / CFR", "COSTO PUESTO TOTAL (CFR + OP.) USD",
    ]
    alineaciones = [
        "left", "left", "left", "left", "center",
        "center", "center", "center",
        "right", "right", "right", "right",
        "right", "right", "right",
        "right", "right",
        "right", "right", "right",
        "right", "right",
    ]
    formatos = [
        "@", "@", "@", "@", "@",
        "@", "@", "#,##0",
        "$#,##0.00", "$#,##0.00", "$#,##0.00", "$#,##0.00",
        "$#,##0.00", '"S/ "#,##0.00', "$#,##0.00",
        "0.00\"%\"", "0.000",
        "$#,##0.00", "$#,##0.00", "$#,##0.00",
        "0.00\"%\"", "$#,##0.00",
    ]

    datos = []
    for c in contenedores:
        datos.append([
            c["numero_factura"],
            c["n_cont_fisico"],
            c["importador_nombre"],
            c["almacen_nombre"],
            c["status_llegada"],
            c["estado_documentario"],
            c["fecha_arribo"] or "-",
            c["cantidad_gastos"],
            c["fijos_despacho_usd"],
            c["post_levante_usd"],
            c["extraordinarios_usd"],
            c["total_gastos_operativos_usd"],
            c["operativos_nativo_usd"],
            c["operativos_nativo_pen"],
            c["pendiente_operativo_usd"],
            c["porcentaje_extraordinarios"],
            tc_ref,
            c["fob_usd"],
            c["flete_usd"],
            c["cfr_usd"],
            c["porcentaje_operativo_sobre_cfr"] if c["porcentaje_operativo_sobre_cfr"] is not None else "-",
            c["costo_puesto_total_usd"],
        ])

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)
    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    ticket = generar_ticket_reporte("GOP")
    return stream, f"Gastos_Operativos_Contenedores_{ticket}.xlsx"


def generar_excel_ranking_proveedores(proveedores: list[dict], tc_ref: float) -> tuple[io.BytesIO, str]:
    """Exporta el Ranking & Exposición de Proveedores Logísticos en Excel."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Ranking Proveedores"

    columnas = [
        "PROVEEDOR", "RUC", "CATEGORÍA", "N° DOCS",
        "FACTURADO USD", "FACTURADO PEN", "TOTAL EQUIV. USD",
        "PAGADO EQUIV. USD", "DEUDA USD", "DEUDA PEN", "DEUDA EQUIV. USD",
        "% PAGADO", "T.C. REF.",
    ]
    alineaciones = [
        "left", "center", "center", "center",
        "right", "right", "right",
        "right", "right", "right", "right",
        "right", "right",
    ]
    formatos = [
        "@", "@", "@", "#,##0",
        "$#,##0.00", '"S/ "#,##0.00', "$#,##0.00",
        "$#,##0.00", "$#,##0.00", '"S/ "#,##0.00', "$#,##0.00",
        "0.00\"%\"", "0.000",
    ]

    datos = [
        [
            p["nombre"], p["ruc"], p["categoria"], p["cantidad_gastos"],
            p["total_usd"], p["total_pen"], p["total_equiv_usd"],
            p["pagado_equiv_usd"], p["pendiente_usd"], p["pendiente_pen"], p["pendiente_equiv_usd"],
            p["porcentaje_pagado"], tc_ref,
        ]
        for p in proveedores
    ]

    aplicar_estilos_profesionales(ws, columnas, datos, formatos, alineaciones)
    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)
    ticket = generar_ticket_reporte("PRV")
    return stream, f"Ranking_Proveedores_Logisticos_{ticket}.xlsx"


