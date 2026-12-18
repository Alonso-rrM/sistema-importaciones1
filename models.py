import datetime
# Agregamos 'Boolean' a las importaciones para el ZAJUSTE
from sqlalchemy import CheckConstraint, Column, Integer, String, Numeric, Date, ForeignKey, DateTime, Text, Boolean, JSON, Index, text
from sqlalchemy import true as sa_true
from sqlalchemy.orm import backref, relationship
from database import Base
from constantes import (
    CanalControl,
    CategoriaProveedor,
    ClaseAduanera,
    EstadoDam,
    EstadoDocumentario,
    EstadoLevante,
    EstadoPago,
    EstadoRegistro,
    FormaPagoVoucher,
    Moneda,
    StatusLlegada,
    TipoEntidadAdjunto,
    TipoGasto,
    TipoValor,
)


def _sql_in(enum_cls) -> str:
    """Construye la lista SQL `'A', 'B'` desde un StrEnum sin escribir literales a mano."""
    return ", ".join(f"'{m.value}'" for m in enum_cls)

# Índices únicos parciales: la base impide por sí sola los duplicados que la aplicación también revisa
# (la revisión de la aplicación sola no basta si dos personas guardan a la vez).
INDICE_VOUCHER_UNICO = "uq_voucher_banco_operacion_activo"
INDICE_GASTO_DOCUMENTO_UNICO = "uq_gasto_documento_activo"
_SOLO_ACTIVOS = text(f"estado_registro = '{EstadoRegistro.ACTIVO}'")
_GASTO_CON_DOCUMENTO = text(f"estado_registro = '{EstadoRegistro.ACTIVO}' AND numero_documento IS NOT NULL AND numero_documento <> ''")

# --- 1. TABLAS CATÁLOGO ---

# [NUEVO] Catálogo de Documentos y su impacto contable
class CatalogoDocumentoPago(Base):
    __tablename__ = "catalogo_documentos_pago"
    id_tipo_doc = Column(Integer, primary_key=True, index=True)
    nombre_documento = Column(String(50), unique=True, nullable=False)
    multiplicador_financiero = Column(Integer, nullable=False)
    # True: el número debe tener formato de comprobante peruano (SERIE-NÚMERO: facturas, boletas, notas).
    # False: número libre (documento de cobranza de la naviera, recibos, etc.).
    exige_formato_comprobante = Column(Boolean, nullable=False, default=True, server_default=sa_true())
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)

    gastos = relationship("RegistroGasto", back_populates="tipo_doc_rel", passive_deletes="all")

# [NUEVO] Historial automatizado de SUNAT
class HistorialTipoCambio(Base):
    __tablename__ = "historial_tipo_cambio"
    fecha = Column(Date, primary_key=True, default=datetime.date.today)
    precio_compra = Column(Numeric(15, 4), nullable=False)
    precio_venta = Column(Numeric(15, 4), nullable=False)

class CatConceptoPago(Base):
    __tablename__ = "cat_conceptos_pagos"
    id_concepto = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), unique=True, nullable=False)
    descripcion = Column(Text)
    tipo_gasto = Column(String(30), default=TipoGasto.FIJO_DESPACHO, nullable=False)
    # Papel del concepto en el despacho (TRIBUTO / PERCEPCION / OMC / NINGUNA). Lo lee la máquina de estados.
    clase_aduanera = Column(String(20), server_default=ClaseAduanera.NINGUNA, default=ClaseAduanera.NINGUNA, nullable=False)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    pagos = relationship("RegistroPago", back_populates="concepto_rel", passive_deletes="all")
    gastos = relationship("RegistroGasto", back_populates="concepto_rel", passive_deletes="all")
    
class CatProveedor(Base):
    __tablename__ = "cat_proveedores"
    id_proveedor = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(200), unique=True, nullable=False)
    ruc = Column(String(11), unique=True)
    # [NUEVO] Clasificación del proveedor
    categoria = Column(String(30), default=CategoriaProveedor.NACIONAL)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    # Agencia de aduanas (grupo) a la que pertenece este RUC; un RUC pertenece a un solo grupo
    id_agente = Column(Integer, ForeignKey("cat_agentes.id_agente"), nullable=True, index=True)

    gastos = relationship("RegistroGasto", back_populates="proveedor_rel", passive_deletes="all")
    agente = relationship("CatAgente", back_populates="proveedores")

class CatAlmacen(Base):
    __tablename__ = "cat_almacenes"
    id_almacen = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), unique=True, nullable=False)
    ubicacion = Column(String(255), nullable=True)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)

class CatBanco(Base):
    __tablename__ = "cat_bancos"
    id_banco = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), unique=True, nullable=False)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)



class CatAgente(Base):
    """
    Agencia de aduanas como GRUPO (marca). Sus RUC son proveedores (cat_proveedores.id_agente): una agencia
    puede operar con varias empresas, cada una con su RUC, y cada RUC pertenece a un solo grupo.
    """
    __tablename__ = "cat_agentes"
    id_agente = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), unique=True, nullable=False)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)

    proveedores = relationship("CatProveedor", back_populates="agente", order_by="CatProveedor.nombre", passive_deletes="all")

    @property
    def cantidad_rucs(self) -> int:
        return len(self.proveedores)

class CatImportador(Base):
    __tablename__ = "cat_importadores"
    id_importador = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(150), unique=True, nullable=False)
    ruc = Column(String(11), unique=True)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)

# --- 1.5 VOUCHERS BANCARIOS ---

class VoucherBancario(Base):
    __tablename__ = "vouchers_bancarios"

    id_voucher = Column(Integer, primary_key=True, index=True)
    banco_id = Column(Integer, ForeignKey("cat_bancos.id_banco"), nullable=False)
    id_importador = Column(Integer, ForeignKey("cat_importadores.id_importador"), nullable=False)
    numero_operacion = Column(String(100), nullable=False)
    forma_pago = Column(
        String(30),
        nullable=False,
        default=FormaPagoVoucher.TRANSFERENCIA,
        server_default=FormaPagoVoucher.TRANSFERENCIA.value,
    )
    monto_total = Column(Numeric(15, 2), nullable=False)
    saldo_disponible = Column(Numeric(15, 2), nullable=False)
    moneda = Column(String(3), nullable=False) # 'USD' o 'PEN'
    fecha_transferencia = Column(Date, nullable=False)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)

    __table_args__ = (
        CheckConstraint("monto_total > 0", name="ck_voucher_monto_total_positivo"),
        CheckConstraint("saldo_disponible >= 0", name="ck_voucher_saldo_no_negativo"),
        CheckConstraint("saldo_disponible <= monto_total", name="ck_voucher_saldo_no_supera_total"),
        CheckConstraint(f"moneda IN ({_sql_in(Moneda)})", name="ck_voucher_moneda"),
        CheckConstraint(f"forma_pago IN ({_sql_in(FormaPagoVoucher)})", name="ck_voucher_forma_pago"),
        Index("idx_voucher_fecha_estado", "fecha_transferencia", "estado_registro"),
        Index("idx_voucher_importador", "id_importador"),
        Index("idx_voucher_banco", "banco_id"),
        Index("idx_voucher_num_op_trgm", "numero_operacion", postgresql_using="gin",
              postgresql_ops={"numero_operacion": "gin_trgm_ops"}),
        # Mismo depósito (banco + N° de operación, sin importar mayúsculas ni espacios) una sola vez entre los activos
        Index(INDICE_VOUCHER_UNICO, "banco_id", text("upper(btrim(numero_operacion))"), unique=True,
              postgresql_where=_SOLO_ACTIVOS),
    )

    version = Column(Integer, nullable=False, default=1)
    __mapper_args__ = {"version_id_col": version}

    banco_rel = relationship("CatBanco")
    importador_rel = relationship("CatImportador")
    pagos_rel = relationship("RegistroPago", back_populates="voucher_rel", passive_deletes="all")

# --- 2. TABLAS PRINCIPALES ---

class MaestroImportacion(Base):
    __tablename__ = "maestro_importaciones"
    __table_args__ = (
        CheckConstraint(f"tipo_valor IS NULL OR tipo_valor IN ({_sql_in(TipoValor)})", name="ck_maestro_tipo_valor"),
        CheckConstraint(f"status_llegada IS NULL OR status_llegada IN ({_sql_in(StatusLlegada)})", name="ck_maestro_status_llegada"),
        Index("idx_maestro_created_id", "created_at", "id_maestro"),
        Index("idx_maestro_importador", "id_importador"),
        Index("idx_maestro_agente", "id_agente"),
        Index("idx_maestro_proveedor", "id_proveedor"),
        Index("idx_maestro_almacen", "id_almacen"),
        Index("idx_maestro_factura_trgm", "numero_factura", postgresql_using="gin",
              postgresql_ops={"numero_factura": "gin_trgm_ops"}),
        Index("idx_maestro_cont_trgm", "n_cont_fisico", postgresql_using="gin",
              postgresql_ops={"n_cont_fisico": "gin_trgm_ops"}),
    )
    id_maestro = Column(Integer, primary_key=True, index=True)
    numero_factura = Column(String(100), unique=True, nullable=False)
    n_cont_fisico = Column(String(100))
    id_agente = Column(Integer, ForeignKey("cat_agentes.id_agente"))
    id_importador = Column(Integer, ForeignKey("cat_importadores.id_importador"))
    id_proveedor = Column(Integer, ForeignKey("cat_proveedores.id_proveedor"))
    documento_transporte = Column(String(100))
    fecha_embarque = Column(Date)
    fecha_arribo = Column(Date, nullable=True)
    status_llegada = Column(String(50), nullable=True, default=StatusLlegada.EN_TRANSITO)
    estado_levante = Column(String(50), nullable=True, default=EstadoLevante.SIN_LEVANTE)
    # [NUEVO] Máquina de Estados Dual y Cronómetro Logístico
    estado_documentario = Column(String(50), server_default=EstadoDocumentario.SIN_NUMERAR, default=EstadoDocumentario.SIN_NUMERAR, nullable=False)
    fecha_levante_maestro = Column(Date, nullable=True)
    fecha_recepcion_almacen = Column(Date, nullable=True)
    id_almacen = Column(Integer, ForeignKey("cat_almacenes.id_almacen"), nullable=True)
    fob_usd = Column(Numeric(15, 2))
    flete_usd = Column(Numeric(15, 2))
    cfr_usd = Column(Numeric(15, 2))
    venta_sucesiva = Column(String(50))
    tipo_valor = Column(String(50), default=TipoValor.DEFINITIVO)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    dams = relationship("DetalleDam", back_populates="maestro", passive_deletes="all")
    agente_rel = relationship("CatAgente")
    importador_rel = relationship("CatImportador")
    proveedor_rel = relationship("CatProveedor")
    almacen_rel = relationship("CatAlmacen")
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    
    # [NUEVO] Bloqueo Optimista
    version = Column(Integer, default=1, nullable=False)
    
    __mapper_args__ = {
        "version_id_col": version
    }

class DetalleDam(Base):
    __tablename__ = "detalle_dams"
    __table_args__ = (
        CheckConstraint(f"canal_control IS NULL OR canal_control IN ({_sql_in(CanalControl)})", name="ck_dam_canal_control"),
        Index("idx_dam_maestro", "id_maestro"),
        Index("idx_dam_numero_trgm", "numero_de_dam", postgresql_using="gin",
              postgresql_ops={"numero_de_dam": "gin_trgm_ops"}),
    )
    id_dam = Column(Integer, primary_key=True, index=True)
    id_maestro = Column(Integer, ForeignKey("maestro_importaciones.id_maestro"), nullable=False)
    numero_de_dam = Column(String(100), unique=True, nullable=False)
    serie = Column(String(50))
    canal_control = Column(String(50))
    monto_valor_provisional_usd = Column(Numeric(15, 2), nullable=True)
    
    # [NUEVO] Control de Aforo Físico
    aforo_realizado = Column(Boolean, default=False)
    # [NUEVO] Máquina de Estados Individual de la DAM
    estado_dam = Column(String(50), server_default=EstadoDam.NUMERADA, default=EstadoDam.NUMERADA, nullable=False)
    fecha_levante = Column(Date, nullable=True)
    
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    maestro = relationship("MaestroImportacion", back_populates="dams")
    pagos = relationship("RegistroPago", back_populates="dam", passive_deletes="all")
    gastos = relationship("RegistroGasto", back_populates="dam", passive_deletes="all")

class RegistroGasto(Base):
    __tablename__ = "registro_gastos"
    __table_args__ = (
        CheckConstraint("monto_original > 0", name="ck_gasto_monto_original_positivo"),
        CheckConstraint(f"moneda IN ({_sql_in(Moneda)})", name="ck_gasto_moneda"),
        CheckConstraint(f"estado_pago IS NULL OR estado_pago IN ({_sql_in(EstadoPago)})", name="ck_gasto_estado_pago"),
        Index("idx_gasto_emision_id", "fecha_emision", "id_gasto"),
        Index("idx_gasto_dam_created", "id_dam", "created_at"),
        Index("idx_gasto_proveedor", "id_proveedor"),
        Index("idx_gasto_concepto", "id_concepto"),
        Index("idx_gasto_tipo_doc", "id_tipo_doc"),
        Index("idx_gasto_estado_pago", "estado_pago"),
        Index("idx_gasto_num_doc_trgm", "numero_documento", postgresql_using="gin",
              postgresql_ops={"numero_documento": "gin_trgm_ops"}),
        # Un mismo comprobante del mismo proveedor (y tipo) una sola vez entre los gastos activos
        Index(INDICE_GASTO_DOCUMENTO_UNICO, "id_proveedor", "id_tipo_doc", "numero_documento", unique=True,
              postgresql_where=_GASTO_CON_DOCUMENTO),
    )
    id_gasto = Column(Integer, primary_key=True, index=True)
    id_dam = Column(Integer, ForeignKey("detalle_dams.id_dam"), nullable=False)
    id_concepto = Column(Integer, ForeignKey("cat_conceptos_pagos.id_concepto"), nullable=False)
    monto_original = Column(Numeric(15, 2), nullable=False)
    moneda = Column(String(3), default=Moneda.USD, nullable=False)
    estado_pago = Column(String(50), default=EstadoPago.PENDIENTE)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # [NUEVO] Control Documental y Proveedores
    id_proveedor = Column(Integer, ForeignKey("cat_proveedores.id_proveedor"))
    id_tipo_doc = Column(Integer, ForeignKey("catalogo_documentos_pago.id_tipo_doc"))
    numero_documento = Column(String(50))
    fecha_emision = Column(Date)   # fecha de emisión del documento (factura, cobranza, C.D.A.)
    observaciones = Column(Text, nullable=True)

    dam = relationship("DetalleDam", back_populates="gastos")
    concepto_rel = relationship("CatConceptoPago", back_populates="gastos")
    pagos = relationship("RegistroPago", back_populates="gasto_rel", passive_deletes="all")
    proveedor_rel = relationship("CatProveedor", back_populates="gastos")
    tipo_doc_rel = relationship("CatalogoDocumentoPago", back_populates="gastos")

class RegistroPago(Base):
    __tablename__ = "registro_pagos"
    __table_args__ = (
        CheckConstraint("importe > 0", name="ck_pago_importe_positivo"),
        CheckConstraint("monto_moneda_origen > 0", name="ck_pago_monto_origen_positivo"),
        CheckConstraint("tipo_cambio > 0", name="ck_pago_tc_positivo"),
        CheckConstraint(f"moneda IN ({_sql_in(Moneda)})", name="ck_pago_moneda"),
        Index("idx_pago_fecha_id", "fecha_pago", "id_pago"),
        Index("idx_pago_gasto", "id_gasto"),
        Index("idx_pago_voucher", "voucher_id"),
        Index("idx_pago_dam", "id_dam"),
        Index("idx_pago_importador", "id_importador"),
    )
    id_pago = Column(Integer, primary_key=True, index=True)
    id_dam = Column(Integer, ForeignKey("detalle_dams.id_dam"), nullable=False)
    id_concepto = Column(Integer, ForeignKey("cat_conceptos_pagos.id_concepto"), nullable=False)
    moneda = Column(String(3), nullable=False)
    importe = Column(Numeric(15, 2), nullable=False)
    tipo_cambio = Column(Numeric(15, 4), nullable=False)
    estado_pago = Column(String(50))
    fecha_pago = Column(Date)
    id_importador = Column(Integer, ForeignKey("cat_importadores.id_importador"))
    id_gasto = Column(Integer, ForeignKey("registro_gastos.id_gasto"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    
    # Parches de Auditoría
    es_ajuste_sistema = Column(Boolean, default=False)
    tipo_cambio_aplicado = Column(Numeric(15, 4))
    
    # [SPRINT 1] Vinculación a Voucher Bancario
    # El voucher puede ser nulo solo si es un Ajuste ZD del sistema
    voucher_id = Column(Integer, ForeignKey("vouchers_bancarios.id_voucher"), nullable=True)
    pago_moneda_cruzada = Column(Boolean, default=False)
    gasto_financiero_tc = Column(Numeric(15, 2), default=0.00)
    monto_moneda_origen = Column(Numeric(15, 2), nullable=False)
    
    dam = relationship("DetalleDam", back_populates="pagos")
    importador = relationship("CatImportador", backref=backref("pagos", passive_deletes="all"))
    concepto_rel = relationship("CatConceptoPago", back_populates="pagos")
    gasto_rel = relationship("RegistroGasto", back_populates="pagos")
    voucher_rel = relationship("VoucherBancario", back_populates="pagos_rel")

# --- 3. TABLAS DE SEGURIDAD, RBAC Y AUDITORÍA ---

class CatRol(Base):
    __tablename__ = "cat_roles"
    id_rol = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(50), unique=True, nullable=False)
    descripcion = Column(Text)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    
    usuarios = relationship("Usuario", back_populates="rol", passive_deletes="all")

class Usuario(Base):
    __tablename__ = "usuarios"
    id_usuario = Column(Integer, primary_key=True, index=True)
    id_rol = Column(Integer, ForeignKey("cat_roles.id_rol"), nullable=False)
    username = Column(String(50), unique=True, nullable=False)
    email = Column(String(100), unique=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    # Último cambio de contraseña (UTC): las sesiones emitidas antes dejan de valer (dependencies.get_current_user)
    clave_cambiada_en = Column(DateTime, nullable=True)
    # Bloqueo temporal por contraseñas erróneas seguidas (UTC). Se limpia al entrar bien o al restablecer la clave.
    intentos_fallidos = Column(Integer, nullable=False, default=0, server_default="0")
    bloqueado_hasta = Column(DateTime, nullable=True)

    rol = relationship("CatRol", back_populates="usuarios")
    audit_logs = relationship("AuditLog", back_populates="usuario", passive_deletes="all")

class SesionRevocada(Base):
    """Sesiones cerradas con «Salir»: su token (jti) ya no vale aunque no haya vencido."""
    __tablename__ = "sesiones_revocadas"
    jti = Column(String(64), primary_key=True)
    expira_en = Column(DateTime, nullable=False, index=True)  # pasada esta hora el token venció solo: la fila se puede borrar

class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("idx_audit_created", "created_at"),
        Index("idx_audit_usuario", "id_usuario"),
        Index("idx_audit_accion", "accion"),
    )
    id_log = Column(Integer, primary_key=True, index=True)
    id_usuario = Column(Integer, ForeignKey("usuarios.id_usuario"), nullable=True) # Puede ser nulo para logins fallidos
    endpoint = Column(String(255), nullable=False)
    accion = Column(String(100), nullable=False)
    ip_address = Column(String(50))
    detalles = Column(Text)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    
    usuario = relationship("Usuario", back_populates="audit_logs")

# --- 4. TABLAS SOMBRA DE AUDITORÍA ---

class AuditoriaMixin:
    """Mixin con las columnas comunes para las tablas sombra de auditoría."""
    id_eliminacion = Column(Integer, primary_key=True, index=True)
    motivo_eliminacion = Column(String(255), nullable=False)
    usuario_id = Column(Integer, nullable=False)
    fecha_eliminacion = Column(DateTime, default=datetime.datetime.utcnow)
    # --- NUEVAS COLUMNAS DE TEXTO LEGIBLE ---
    nombre_usuario_ejecutor = Column(String(150))
    identificador_principal = Column(String(255))
    detalles_legibles = Column(JSON)
    

class MaestroEliminado(AuditoriaMixin, Base):
    __tablename__ = "maestros_eliminados"
    
    id_maestro = Column(Integer)
    numero_factura = Column(String(100), nullable=False)
    n_cont_fisico = Column(String(100))
    id_agente = Column(Integer)
    id_importador = Column(Integer)
    id_proveedor = Column(Integer)
    documento_transporte = Column(String(100))
    fecha_embarque = Column(Date)
    fecha_arribo = Column(Date, nullable=True)
    status_llegada = Column(String(50), nullable=True, default=StatusLlegada.EN_TRANSITO)
    estado_levante = Column(String(50), nullable=True, default=EstadoLevante.SIN_LEVANTE)
    id_almacen = Column(Integer, nullable=True)
    fob_usd = Column(Numeric(15, 2))
    flete_usd = Column(Numeric(15, 2))
    cfr_usd = Column(Numeric(15, 2))
    venta_sucesiva = Column(String(50))
    tipo_valor = Column(String(50), default=TipoValor.DEFINITIVO)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    version = Column(Integer, default=1, nullable=False)

class DamEliminada(AuditoriaMixin, Base):
    __tablename__ = "dams_eliminadas"
    
    id_dam = Column(Integer)
    id_maestro = Column(Integer, nullable=False)
    numero_de_dam = Column(String(100), nullable=False)
    serie = Column(String(50))
    canal_control = Column(String(50))
    monto_valor_provisional_usd = Column(Numeric(15, 2), nullable=True)
    aforo_realizado = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class GastoEliminado(AuditoriaMixin, Base):
    __tablename__ = "gastos_eliminados"
    
    id_gasto = Column(Integer)
    id_dam = Column(Integer, nullable=False)
    id_concepto = Column(Integer, nullable=False)
    monto_original = Column(Numeric(15, 2), nullable=False)
    moneda = Column(String(3), default=Moneda.USD, nullable=False)
    estado_pago = Column(String(50), default=EstadoPago.PENDIENTE)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    id_proveedor = Column(Integer)
    id_tipo_doc = Column(Integer)
    numero_documento = Column(String(50))
    fecha_emision = Column(Date)   # fecha de emisión del documento (factura, cobranza, C.D.A.)
    observaciones = Column(Text, nullable=True)

class PagoEliminado(AuditoriaMixin, Base):
    __tablename__ = "pagos_eliminados"
    
    id_pago = Column(Integer)
    id_dam = Column(Integer, nullable=False)
    id_concepto = Column(Integer, nullable=False)
    moneda = Column(String(3), nullable=False)
    importe = Column(Numeric(15, 2), nullable=False)
    tipo_cambio = Column(Numeric(15, 4), nullable=False)
    estado_pago = Column(String(50))
    fecha_pago = Column(Date)
    id_importador = Column(Integer)
    id_gasto = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    estado_registro = Column(String(20), default=EstadoRegistro.ACTIVO)
    es_ajuste_sistema = Column(Boolean, default=False)
    tipo_cambio_aplicado = Column(Numeric(15, 4))
    # [SPRINT 1] Columnas de Voucher
    voucher_id = Column(Integer)
    pago_moneda_cruzada = Column(Boolean, default=False)
    gasto_financiero_tc = Column(Numeric(15, 2), default=0.00)
    monto_moneda_origen = Column(Numeric(15, 2))

class VoucherEliminado(Base, AuditoriaMixin):
    __tablename__ = "vouchers_eliminados"

    id_voucher = Column(Integer)
    banco_id = Column(Integer)
    id_importador = Column(Integer)
    numero_operacion = Column(String(100))
    forma_pago = Column(String(30))
    monto_total = Column(Numeric(15, 2))
    saldo_disponible = Column(Numeric(15, 2))
    moneda = Column(String(3))
    fecha_transferencia = Column(Date)
    estado_registro = Column(String(20))
    version = Column(Integer)

# --- 5. REGISTROS DE IDEMPOTENCIA ---
class RegistroIdempotencia(Base):
    __tablename__ = "registro_idempotencia"
    clave_idempotencia = Column(String(100), primary_key=True, index=True, unique=True)
    endpoint = Column(String(255), nullable=False)
    respuesta_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


# --- 6. ADJUNTOS (PDF / IMÁGENES DE FACTURAS Y VOUCHERS) ---
class Adjunto(Base):
    __tablename__ = "adjuntos"
    __table_args__ = (
        CheckConstraint("tamano_bytes > 0", name="ck_adjunto_tamano_positivo"),
        CheckConstraint(
            f"entidad_tipo IN ('{TipoEntidadAdjunto.GASTO.value}', '{TipoEntidadAdjunto.VOUCHER.value}')",
            name="ck_adjunto_entidad_tipo",
        ),
        Index("idx_adjunto_entidad", "entidad_tipo", "entidad_id"),
    )
    id_adjunto = Column(Integer, primary_key=True, index=True)
    entidad_tipo = Column(String(20), nullable=False)
    entidad_id = Column(Integer, nullable=False)
    nombre_original = Column(String(255), nullable=False)
    nombre_guardado = Column(String(120), unique=True, nullable=False)
    tipo_mime = Column(String(100), nullable=False)
    tamano_bytes = Column(Integer, nullable=False)
    subido_por = Column(Integer, ForeignKey("usuarios.id_usuario"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
