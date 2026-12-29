"""Opens every DXF with ezdxf: no errors, inches, only CUT and BEND layers, every cut outline closed."""
import pathlib
import sys

import ezdxf

files = sorted(pathlib.Path(sys.argv[1]).glob("*.dxf"))
assert files, "no DXF files to check"
for f in files:
    doc = ezdxf.readfile(f)
    errors = doc.audit().errors
    assert not errors, f"{f.name}: {[e.message for e in errors]}"
    assert doc.header.get("$INSUNITS") in (1, None), f"{f.name}: not in inches"
    entities = list(doc.modelspace())
    assert {e.dxf.layer for e in entities} <= {"CUT", "BEND"}, f"{f.name}: unexpected layer"
    cuts = [e for e in entities if e.dxf.layer == "CUT"]
    assert cuts and all(e.dxftype() == "POLYLINE" and e.is_closed for e in cuts), f"{f.name}: open cut outline"
print(f"{len(files)} DXF files OK")
