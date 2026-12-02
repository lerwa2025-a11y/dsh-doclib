# dsh-doclib v4.6.3-release（完整整合正式包）

基于 v4.4（松烟青瓷）基线整合了 v4.5 + v4.6 + v4.6.1 + v4.6.2 + 圆角阶梯修正（`mark.df-mark` 改为 `4px`），可直接用于正式更新。

## 包含文件
- `client.js`（严格 CRLF）
- `index.js`（LF）
- `vault.js`（LF）
- `reader-settings.js`（LF）
- `v4.6.3-release.patch`（LF，相对 v4.4 基线的完整统一补丁）
- `README.md`

## 安装方式
1. 将包内 `client.js`、`index.js`、`vault.js`、`reader-settings.js` 覆盖到插件对应路径。
2. 因包含服务端文件改动，覆盖后请**重启 DSH** 生效。
