param([string]$out, [string]$stop)
"sec,cpu_pct,mem_mb" | Out-File $out -Encoding ascii
$t0 = Get-Date
while (-not (Test-Path $stop)) {
  $cpu = (Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 1).CounterSamples[0].CookedValue
  $mem = (Get-Process | Where-Object { $_.ProcessName -match '^(node|chrome|chrome-headless-shell|remotion|compositor|ffmpeg)' } | Measure-Object WorkingSet64 -Sum).Sum / 1MB
  ("{0:N0},{1:N0},{2:N0}" -f ((Get-Date) - $t0).TotalSeconds, $cpu, $mem) | Out-File $out -Append -Encoding ascii
}
