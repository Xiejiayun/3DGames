# 站点验证与发布

- 保留必经检查名 `Validate site`。所有游戏测试、构建与发布包 dry-run 均需通过后，`Validate site` 才可返回 `success`；失败、取消或跳过都不是成功。
- 校验任务不使用 Cloudflare 部署凭据。
- 只有 `deploy` 任务可使用 Cloudflare 部署凭据。它依赖 `validate`，只在 `main` 的 `push` 或 `workflow_dispatch` 事件下检出本次通过验证的 SHA 重新构建并部署。不要通过跳过测试或手动部署来处理超时。
