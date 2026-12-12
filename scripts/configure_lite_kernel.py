"""Point the generated JupyterLite site to the bundled kernel when available."""

import json
from pathlib import Path


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    lite = root / '_build' / 'html' / 'lite'
    config_file = lite / 'jupyter-lite.json'
    config = json.loads(config_file.read_text(encoding='utf-8'))
    plugin = '@jupyterlite/pyodide-kernel-extension:kernel'
    settings = config['jupyter-config-data'].setdefault('litePluginSettings', {})
    if (lite / 'static' / 'pyodide' / 'pyodide.mjs').is_file():
        url = './static/pyodide/pyodide.mjs'
    else:
        defaults = json.loads((root / 'jupyter-lite.json').read_text(encoding='utf-8'))
        url = defaults['jupyter-config-data']['litePluginSettings'][plugin]['pyodideUrl']
    settings.setdefault(plugin, {})['pyodideUrl'] = url
    config_file.write_text(json.dumps(config, indent=2) + '\n', encoding='utf-8')
