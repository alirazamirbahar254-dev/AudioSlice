from pathlib import Path
import sys

backend_directory = str(Path(__file__).resolve().parent / "backend")
if backend_directory not in sys.path:
    # backend/main.py imports sibling modules as top-level modules.
    sys.path.insert(0, backend_directory)

from main import app
