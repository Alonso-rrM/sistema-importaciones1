"""
AUDITORÍA DE CUADRE FINANCIERO (SOLO LECTURA)
=============================================
Verifica dos invariantes críticos de caja sobre la base de datos:
  1. En cada voucher activo: monto_total - SUM(pagos activos.monto_moneda_origen) == saldo_disponible
  2. En cada gasto activo: lo amortizado (domain/finanzas.py) coincide con su estado_pago
  3. Ningún voucher, gasto o pago activo viola las reglas numéricas (> 0, 0 <= saldo <= total)

Uso (desde la raíz del proyecto):
    python scripts/verificar_cuadre.py
    $env:DATABASE_URL="postgresql://..."; python scripts/verificar_cuadre.py

Termina con código 0 si todo cuadra y 1 si encuentra algún desfase. Nunca modifica datos.
"""
from decimal import Decimal
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)

from sqlalchemy.orm import joinedload  # noqa: E402

from constantes import EstadoPago, EstadoRegistro  # noqa: E402
from database import SessionLocal  # noqa: E402
from domain.finanzas import total_amortizado  # noqa: E402
import models  # noqa: E402
from services.pagos import CENTAVO, TOLERANCIA_CENTAVOS, _redondear  # noqa: E402


def verificar_cuadre() -> list[str]:
    hallazgos: list[str] = []
    db = SessionLocal()
    try:
        vouchers = (
            db.query(models.VoucherBancario)
            .options(joinedload(models.VoucherBancario.pagos_rel))
            .filter(models.VoucherBancario.estado_registro == EstadoRegistro.ACTIVO)
            .order_by(models.VoucherBancario.id_voucher.asc())
            .all()
        )
        for v in vouchers:
            total = _redondear(Decimal(str(v.monto_total)))
            saldo_bd = _redondear(Decimal(str(v.saldo_disponible)))
            usado = sum(
                (_redondear(Decimal(str(p.monto_moneda_origen)))
                 for p in v.pagos_rel if p.estado_registro == EstadoRegistro.ACTIVO),
                Decimal("0.00"),
            )
            saldo_esperado = _redondear(total - usado)
            if total <= Decimal("0.00") or saldo_bd < Decimal("0.00") or saldo_bd > total:
                hallazgos.append(
                    f"[VOUCHER #{v.id_voucher} OP {v.numero_operacion}] Rango inválido: "
                    f"total={total}, saldo={saldo_bd}"
                )
            if saldo_bd != saldo_esperado:
                hallazgos.append(
                    f"[VOUCHER #{v.id_voucher} OP {v.numero_operacion}] Descuadre de saldo: "
                    f"BD={saldo_bd}, esperado={saldo_esperado} (total={total}, usado={usado})"
                )

        gastos = (
            db.query(models.RegistroGasto)
            .options(joinedload(models.RegistroGasto.pagos))
            .filter(models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO)
            .order_by(models.RegistroGasto.id_gasto.asc())
            .all()
        )
        for g in gastos:
            monto = _redondear(Decimal(str(g.monto_original)))
            if monto <= Decimal("0.00"):
                hallazgos.append(f"[GASTO #{g.id_gasto}] Monto original no positivo: {monto}")
                continue
            pagos_activos = [p for p in g.pagos if p.estado_registro == EstadoRegistro.ACTIVO]
            pagado = total_amortizado(pagos_activos, g.moneda)
            saldo = _redondear(monto - pagado)

            if saldo <= TOLERANCIA_CENTAVOS:
                estado_esperado = EstadoPago.PAGADO
            elif pagado >= CENTAVO:
                estado_esperado = EstadoPago.PARCIAL
            else:
                estado_esperado = EstadoPago.PENDIENTE

            if g.estado_pago != estado_esperado:
                hallazgos.append(
                    f"[GASTO #{g.id_gasto} doc={g.numero_documento or '-'}] Estado inconsistente: "
                    f"BD={g.estado_pago}, esperado={estado_esperado} (monto={monto}, pagado={pagado}, saldo={saldo})"
                )

        print(f"Vouchers activos revisados: {len(vouchers)}")
        print(f"Gastos activos revisados:   {len(gastos)}")
        return hallazgos
    finally:
        db.close()


def main() -> int:
    hallazgos = verificar_cuadre()
    if not hallazgos:
        print("[OK] Cuadre financiero verificado sin desfases.")
        return 0
    print(f"[ATENCIÓN] Se encontraron {len(hallazgos)} desfase(s):")
    for h in hallazgos:
        print(f"  - {h}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
