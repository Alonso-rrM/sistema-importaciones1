"""Los scripts de PowerShell no se pueden ejecutar en el CI (Linux): se cuida aquí lo que sí se puede comprobar."""
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
PS1 = sorted(SCRIPTS.glob("*.ps1"))


@pytest.mark.parametrize("ruta", PS1, ids=lambda r: r.name)
def test_formato_para_windows_powershell(ruta):
    """Windows PowerShell 5.1 solo entiende bien los acentos si el archivo trae BOM UTF-8; los saltos son CRLF."""
    crudo = ruta.read_bytes()
    assert crudo.startswith(b"\xef\xbb\xbf"), f"{ruta.name} debe guardarse como UTF-8 con BOM"
    assert b"\r\n" in crudo and b"\n" not in crudo.replace(b"\r\n", b""), f"{ruta.name} debe usar saltos de línea CRLF"


def test_respaldo_protegido():
    texto = (SCRIPTS / "respaldo_automatico.ps1").read_text(encoding="utf-8-sig")
    assert '"--dbname=$base"' in texto, "el nombre de la base se pasa como opción, no como argumento suelto"
    assert "Rotar-Respaldos" in texto and "$MinimoAConservar" in texto, "la rotación debe conservar un mínimo de respaldos"
    programar = (SCRIPTS / "programar_respaldo.ps1").read_text(encoding="utf-8-sig")
    assert "icacls.exe" in programar and "/inheritance:r" in programar, "la carpeta de respaldos debe restringirse"
