const express = require("express");
const app = express();
const port = process.env.PORT || 3000;
const exec = require("child_process").exec;
const { createProxyMiddleware } = require("http-proxy-middleware");
const fs = require("fs");

app.get("/", (req, res) => { res.send("System Secure & Running"); });

// 2. 代理转发
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      if (res && typeof res.writeHead === 'function') {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Core process is initializing, please wait...");
      }
    },
  })
);

// 3. 从模板生成 Xray 配置（UUID 来自环境变量 XRAY_UUID，不进仓库）
function writeXrayConfig() {
  const uuid = process.env.XRAY_UUID;
  if (!uuid) {
    console.error("致命错误: 未设置 XRAY_UUID 环境变量");
    return false;
  }
  if (!fs.existsSync("config.template.json")) {
    console.error("致命错误: 根目录未找到 config.template.json");
    return false;
  }
  const tpl = fs.readFileSync("config.template.json", "utf8");
  if (!tpl.includes("__XRAY_UUID__")) {
    console.error("致命错误: config.template.json 缺少 __XRAY_UUID__ 占位符");
    return false;
  }
  fs.writeFileSync("config.json", tpl.split("__XRAY_UUID__").join(uuid));
  return true;
}

// 4. 启动逻辑：解压 -> 赋权 -> 启动
// 无保活：Altare 的应用不休眠，不需要自 ping，也不需要定时检查进程
// 内核输出直接丢弃，不落盘
function startWeb() {
  if (!fs.existsSync("src.tar.gz")) {
    console.error("致命错误: 根目录未找到 src.tar.gz");
    return;
  }
  if (!writeXrayConfig()) return;

  const setupCMD = "rm -f error.log && tar -zxvf src.tar.gz && chmod +x ./web.js && ./web.js -c ./config.json > /dev/null 2>&1 &";

  exec(setupCMD, (err) => {
    if (err) console.log("启动指令执行失败: " + err);
  });
}

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
  startWeb();
});
