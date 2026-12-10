from pathlib import Path
import json,sys,zipfile
base=Path(__file__).resolve().parent
pkg=json.loads((base/'package.json').read_text())
out=Path(sys.argv[1]).resolve()
manifest='''<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="{name}" Version="{version}" Publisher="{publisher}"/><DisplayName>MSGSTUDIO GitHub Preview</DisplayName><Description xml:space="preserve">Saved GitHub HTML/CSS to the existing MSGSTUDIO shared preview.</Description><Categories>Other</Categories><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.95.0"/><Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/></Assets>
</PackageManifest>'''.format(**pkg)
types='''<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="cjs" ContentType="application/javascript"/><Default Extension="md" ContentType="text/markdown"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>'''
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as archive:
 archive.writestr('extension.vsixmanifest',manifest)
 archive.writestr('[Content_Types].xml',types)
 for name in ['package.json','extension.cjs','bridge.cjs','allowlist.json','README.md']:
  archive.write(base/name,'extension/'+name)
print(str(out))
