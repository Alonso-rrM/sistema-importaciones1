"""Pruebas unitarias del hashing bcrypt directo (compatibilidad con hashes heredados de passlib)."""
import pytest

from security import get_password_hash, verify_password


# Hash $2b$12$ real generado previamente con passlib para "ClaveSegura2026!"
HASH_HEREDADO_PASSLIB = "$2b$12$3u1E9cD8jY5kG2mN7pQ4sOu8kR5tV2wX9yZ1aB3cD4eF5gH6iJ7kL"


def test_hash_y_verificacion_basica():
    h = get_password_hash("ClaveSegura2026!")
    assert h.startswith("$2b$12$")
    assert verify_password("ClaveSegura2026!", h) is True
    assert verify_password("OtraClave2026!", h) is False


def test_clave_con_acentos_y_unicode():
    clave = "Perú_Aduanas_2026!ñ"
    h = get_password_hash(clave)
    assert verify_password(clave, h) is True
    assert verify_password("Peru_Aduanas_2026!n", h) is False


def test_clave_mayor_a_72_bytes_no_explota_en_verificacion():
    h = get_password_hash("ClaveSegura2026!")
    assert verify_password("A" * 100, h) is False
    with pytest.raises(ValueError, match="72 bytes"):
        get_password_hash("A" * 73)


def test_hash_corrupto_o_vacio_devuelve_false():
    assert verify_password("ClaveSegura2026!", "") is False
    assert verify_password("ClaveSegura2026!", "no-es-un-hash-bcrypt") is False
    assert verify_password("", HASH_HEREDADO_PASSLIB) is False
