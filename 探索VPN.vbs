' Tansuo VPN silent launcher: starts the local server without a console window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir

node = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node.exe"

cmd = """" & node & """ """ & dir & "\server.js"""
sh.Run cmd, 0, False
