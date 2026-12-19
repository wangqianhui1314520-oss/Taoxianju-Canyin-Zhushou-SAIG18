import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

export function modelKey() {
  const env = process.env.MARKYIN_API_KEY?.trim();
  if (env) return env;
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return '';
  const path = join(process.env.LOCALAPPDATA, 'SAIG', 'Taoxianju', 'markyin.dpapi');
  if (!existsSync(path)) return '';
  const ps = join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const result = spawnSync(ps, ['-NoLogo','-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; $v=ConvertTo-SecureString ([IO.File]::ReadAllText($env:TXJ_CRED_PATH)); try {[Console]::Write([Net.NetworkCredential]::new('', $v).Password)} finally {$v.Dispose()}"],
    {env:{SystemRoot:process.env.SystemRoot,USERPROFILE:process.env.USERPROFILE,LOCALAPPDATA:process.env.LOCALAPPDATA,TXJ_CRED_PATH:path,PSModulePath:join(ps,'..','Modules')},encoding:'utf8',windowsHide:true,timeout:5000});
  return result.status === 0 ? result.stdout.trim() : '';
}
