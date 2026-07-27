# MindAtlas MBTI 人格探索测试

纯原生 HTML、CSS、JavaScript 实现，无框架、无构建步骤、无远程依赖。

## 本地运行

直接双击 `index.html` 即可。测试进度、主题偏好和历史报告保存在当前浏览器的 `localStorage` 中。

也可以在项目目录运行任意静态服务器，例如：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000/`。

## 部署到 GitHub Pages

1. 在 GitHub 创建一个新仓库。
2. 将本目录中的 `index.html`、`style.css`、`script.js`、`data.js`、`assets/` 上传到仓库根目录。
3. 打开仓库的 `Settings` → `Pages`。
4. 在 `Build and deployment` 中选择 `Deploy from a branch`。
5. 分支选择 `main`，目录选择 `/ (root)`，然后保存。
6. 等待部署完成，GitHub 会提供公开访问地址。

项目全部使用相对路径，部署到用户站点或项目子路径时均可正常加载。

## AI 接口扩展

当前 `window.aiReportGenerator(context)` 使用本地规则生成个性化内容。接入真实模型时，应将请求发送到安全的后端或 Serverless 代理，并保持该函数的输入输出结构；不要将 API 密钥写入浏览器代码。

## 使用说明

本测试用于自我探索与日常交流，不构成医学、临床心理或职业诊断。
