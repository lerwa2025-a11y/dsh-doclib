# 同步插件源码：安装目录 -> 源码仓库
#
# 为什么需要它：DSH 实际运行的是安装目录里的文件
#   E:\AGENT\DSH\dsh-home\profiles\desktop\node_modules\dsh-doclib\
# 而版本管理在源码仓库里
#   S:\Agent自定义目录\第三方工作区\云端项目\资料库插件\插件源码\
#
# 【2026-11-18 起的新布置 —— 防止被 npm 官方版覆盖】
#   profile 的 package.json 里依赖已从 "dsh-doclib": "0.3.3" 改成
#     "dsh-doclib": "file:E:/AGENT/DSH/dsh-home/plugins-src/dsh-doclib"
#   起因：一次 pnpm 重装从 npm 拉回 0.3.3，把安装目录 22 个文件全冲掉，
#         面板名从「工作台」变回「资料库」，studio-session.js 等新文件直接消失。
#   现在 pnpm 装的是本地这份 plugins-src\dsh-doclib，
#   它和 node_modules\dsh-doclib 是**同一批硬链接文件**（同 inode），
#   改哪边都是改同一份，重装也不会再被官方版顶掉。
#
#   注意：pnpm 按 package.json 的 files 清单硬链接文件。
#   新增文件必须同时加进 files 清单，否则装完 node_modules 里没有它
#   （skills-list.js 就踩过这个坑）。
#   改完 files 清单后要重新装一次才生效：
#     cd E:\AGENT\DSH\dsh-home\profiles\desktop
#     Remove-Item -Recurse -Force node_modules\dsh-doclib
#     node E:\AGENT\DSH\dsh-home\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs install
#
# 改完插件后跑一次这个脚本，把改动同步进 git，然后提交。
# 默认只同步不提交；加 -Commit 参数则自动提交（提交信息用 -Message 指定）。
#
# 用法：
#   .\同步源码.ps1                              # 只同步，自己看 git status
#   .\同步源码.ps1 -Commit -Message "修xx"      # 同步并提交

param(
  [switch]$Commit,
  [string]$Message = ''
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::UTF8

$Inst = 'E:\AGENT\DSH\dsh-home\profiles\desktop\node_modules\dsh-doclib'
$Src = $PSScriptRoot

if (-not (Test-Path -LiteralPath $Inst)) { Write-Host "安装目录不存在：$Inst" -ForegroundColor Red; exit 1 }
if (-not (Test-Path -LiteralPath $Src)) { Write-Host "源码仓库不存在：$Src" -ForegroundColor Red; exit 1 }

Write-Host '=== 同步文件 ===' -ForegroundColor Cyan

# 要同步的清单：源码 = 安装目录里这些
$files = @(
  'client.js', 'index.js', 'vault.js', 'package.json',
  'reader-settings.js', 'ebook.js', 'store.js',
  'studio-binding.js', 'copy-desk.js', 'write-desk.js', 'libraries.js', 'ai-edit.js', 'history.js', 'studio-session.js', 'skills-list.js',
  'material-groups.js', 'tools.js', 'tools-core.js', 'write-experts.js', 'factory-personas.json',
  'pet-host.js', 'speech-host.js', 'win-dialog-process.js',
  'cordis.patch.yml', 'icon.svg', 'icon-vault.svg', 'icon.png', 'README.md', '架构说明_文案台与写作台.md', 'LICENSE'
)

$copied = 0
foreach ($f in $files) {
  $from = Join-Path $Inst $f
  $to = Join-Path $Src $f
  if (-not (Test-Path -LiteralPath $from)) { continue }
  if (-not (Test-Path -LiteralPath $to)) {
    Write-Host "  新增 $f" -ForegroundColor Yellow
  }
  Copy-Item -LiteralPath $from -Destination $to -Force
  $copied++
}

# 测试文件（*.mjs）
Get-ChildItem -LiteralPath $Inst -Filter '*.mjs' -File -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $Src $_.Name) -Force
  $copied++
}

# locale：用 -Recurse 但先清空目标，避免嵌套成 locale\locale
$instLocale = Join-Path $Inst 'locale'
$srcLocale = Join-Path $Src 'locale'
if (Test-Path -LiteralPath $instLocale) {
  if (Test-Path -LiteralPath $srcLocale) { Remove-Item -LiteralPath $srcLocale -Recurse -Force }
  Copy-Item -LiteralPath $instLocale -Destination $srcLocale -Recurse -Force
  Write-Host '  locale\ 已同步' -ForegroundColor Yellow
}

# skills / pet / speech：递归同步插件内置资源目录（先清空目标避免残留旧文件）
foreach ($dirName in @('skills', 'pet', 'speech')) {
  $instSub = Join-Path $Inst $dirName
  $srcSub = Join-Path $Src $dirName
  if (Test-Path -LiteralPath $instSub) {
    if (Test-Path -LiteralPath $srcSub) { Remove-Item -LiteralPath $srcSub -Recurse -Force }
    Copy-Item -LiteralPath $instSub -Destination $srcSub -Recurse -Force
    Write-Host "  $dirName\ 已同步" -ForegroundColor Yellow
  }
}

Write-Host "  共 $copied 个文件 + locale\ + skills\ + pet\ + speech\" -ForegroundColor Green
Write-Host ''

# 逐字节核对
Write-Host '=== 核对 ===' -ForegroundColor Cyan
$bad = @()
foreach ($f in $files) {
  $from = Join-Path $Inst $f
  $to = Join-Path $Src $f
  if (-not (Test-Path -LiteralPath $from)) { continue }
  if (-not (Test-Path -LiteralPath $to)) { $bad += "$f（缺失）"; continue }
  $a = (Get-FileHash -LiteralPath $from -Algorithm SHA256).Hash
  $b = (Get-FileHash -LiteralPath $to -Algorithm SHA256).Hash
  if ($a -ne $b) { $bad += $f }
}
if ($bad.Count -eq 0) {
  Write-Host '  全部一致' -ForegroundColor Green
} else {
  Write-Host "  不一致：$($bad -join ', ')" -ForegroundColor Red
}
Write-Host ''

# git 状态
Write-Host '=== git status ===' -ForegroundColor Cyan
git -C $Src status --short

if ($Commit) {
  if ([string]::IsNullOrWhiteSpace($Message)) {
    Write-Host ''
    Write-Host '要提交的话得给 -Message' -ForegroundColor Red
    exit 1
  }
  Write-Host ''
  Write-Host '=== 提交 ===' -ForegroundColor Cyan
  git -C $Src add -A
  $msgFile = Join-Path $env:TEMP 'dsh-doclib-commit-msg.txt'
  [System.IO.File]::WriteAllText($msgFile, $Message, (New-Object System.Text.UTF8Encoding($false)))
  git -C $Src commit -F $msgFile
  Write-Host ''
  git -C $Src log --oneline -1
}
