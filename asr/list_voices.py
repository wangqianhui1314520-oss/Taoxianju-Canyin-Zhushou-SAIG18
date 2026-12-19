import subprocess

ps = r"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | ForEach-Object { Write-Output ($_.VoiceInfo.Name + ' | ' + $_.VoiceInfo.Culture) }
"""
r = subprocess.run(["powershell", "-NoProfile", "-Command", ps],
                   capture_output=True, text=True, errors="replace", timeout=60)
print(r.stdout)
print("ERR:", r.stderr[:300])
