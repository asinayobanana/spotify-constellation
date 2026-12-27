# 지정한 창을 바탕화면 아이콘 뒤에 붙인다.
param([Parameter(Mandatory)][long]$Hwnd)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W {
  public delegate bool Proc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Proc p, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr child, IntPtr parent);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
"@
[void][W]::SetProcessDPIAware()
$progman = [W]::FindWindow("Progman", [NullString]::Value)
$r = [IntPtr]::Zero
[void][W]::SendMessageTimeout($progman, 0x052C, [IntPtr]0xD, [IntPtr]1, 0, 1000, [ref]$r)
$child = [IntPtr]$Hwnd
$icons = [W]::FindWindowEx($progman, [IntPtr]::Zero, "SHELLDLL_DefView", [NullString]::Value)
if ($icons -ne [IntPtr]::Zero) {
  # Windows 11 24H2 이후: 아이콘 창과 같은 부모(Progman) 아래, 아이콘 바로 뒤에 둔다.
  [void][W]::SetParent($child, $progman)
  [void][W]::SetWindowPos($child, $icons, 0, 0, 0, 0, 0x0013)
} else {
  # 이전 구조: 아이콘을 가진 WorkerW 다음의 WorkerW 에 붙인다.
  $script:target = [IntPtr]::Zero
  [void][W]::EnumWindows({ param($h, $l)
    if ([W]::FindWindowEx($h, [IntPtr]::Zero, "SHELLDLL_DefView", [NullString]::Value) -ne [IntPtr]::Zero) {
      $script:target = [W]::FindWindowEx([IntPtr]::Zero, $h, "WorkerW", [NullString]::Value)
    }
    return $true }, [IntPtr]::Zero)
  if ($script:target -eq [IntPtr]::Zero) { Write-Error "배경 창을 찾지 못했어"; exit 1 }
  [void][W]::SetParent($child, $script:target)
}
