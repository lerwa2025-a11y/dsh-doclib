// win-dialog-process.js —— Windows 原生文件/文件夹对话框启动器
//
// 优先使用 PowerShell 7（pwsh）：.NET 新版 WinForms 的 FolderBrowserDialog 会升级成
// Windows 现代系统选择器（IFileOpenDialog），中文系统下自带「选择文件夹 / 桌面 / 文档」等中文。
// 如果目标机器没有安装 PowerShell 7（spawn 报 ENOENT），自动回退到 Windows 自带的
// Windows PowerShell 5.1（powershell.exe），并在脚本最前面强制线程 UI 文化为 zh-CN，
// 这样旧版 WinForms 对话框也会按中文资源显示，不会再出现「Browse For Folder / Desktop」。
import { spawn } from 'node:child_process'

const FORCE_ZH_CN_CULTURE = [
  "[System.Threading.Thread]::CurrentThread.CurrentUICulture = [System.Globalization.CultureInfo]::GetCultureInfo('zh-CN')",
  "[System.Threading.Thread]::CurrentThread.CurrentCulture = [System.Globalization.CultureInfo]::GetCultureInfo('zh-CN')",
].join('; ') + '; '

/**
 * 执行一段 PowerShell 对话框脚本，返回 { code, stdout, stderr }。
 * @param {string} script 完整的 PowerShell 脚本（单行或含换行均可）
 * @param {{ env?: Record<string,string>, windowsHide?: boolean }} [options]
 */
export function runPowerShellDialog(script, options = {}) {
  const spawnOpts = {
    windowsHide: options.windowsHide !== false,
    env: options.env || process.env,
  }

  return new Promise((resolve, reject) => {
    const attempt = (exe, isFallback) => {
      const effectiveScript = isFallback ? FORCE_ZH_CN_CULTURE + script : script
      let child
      try {
        child = spawn(exe, ['-NoProfile', '-STA', '-Command', effectiveScript], spawnOpts)
      } catch (err) {
        if (!isFallback && err && err.code === 'ENOENT') {
          attempt('powershell.exe', true)
          return
        }
        reject(err)
        return
      }
      let stdout = ''
      let stderr = ''
      let delegated = false
      let settled = false
      if (child.stdout) {
        child.stdout.setEncoding('utf8')
        child.stdout.on('data', (d) => { stdout += d })
      }
      if (child.stderr) {
        child.stderr.setEncoding('utf8')
        child.stderr.on('data', (d) => { stderr += d })
      }
      child.on('error', (err) => {
        if (settled) return
        if (!isFallback && err && err.code === 'ENOENT') {
          delegated = true
          attempt('powershell.exe', true)
          return
        }
        settled = true
        reject(err)
      })
      child.on('close', (code) => {
        if (delegated || settled) return
        settled = true
        resolve({
          code: typeof code === 'number' ? code : (stdout.trim() ? 0 : 1),
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        })
      })
    }
    attempt('pwsh', false)
  })
}
