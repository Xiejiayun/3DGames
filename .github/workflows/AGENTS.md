# 站点验证与发布

- 保留必经检查名 `Validate site`。只有 `validate-ace-playability`、`validate-ace`、`validate-action-games`、`validate-strategy-site` 四个并行前置任务都返回 `success` 才可通过；失败、取消或跳过都不是成功。
- 各并行校验任务均从 `npm ci` + `npm run build`（生成 `dist/` 及自托管 Three.js 依赖包）开始，不使用 Cloudflare 部署凭据。
- 只有 `deploy` 任务可使用 Cloudflare 部署凭据。它依赖 `validate`，只在 `main` 的 `push` 或 `workflow_dispatch` 事件下检出本次通过验证的 SHA 重新构建并部署。PR 分支启用 `cancel-in-progress`，`main` 保持串行不取消。不要通过跳过测试或手动部署来处理超时。
