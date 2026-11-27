const express = require("express");
const app = express();
const port = process.env.PORT || 3000;
const exec = require("child_process").exec;
const { createProxyMiddleware } = require("http-proxy-middleware");
const fetch = require("node-fetch");
const fs = require("fs");
const net = require("net");
const self_host = process.env.RENDER_EXTERNAL_HOSTNAME || process.env.APP_HOSTNAME;
const self_url = self_host ? "https://" + self_host : null;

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

// 4. 强化版启动逻辑
function startWeb() {
  // 步骤：1. 检查压缩包 -> 2. 解压 -> 3. 赋权 -> 4. 启动
  if (!fs.existsSync("src.tar.gz")) {
    console.error("致命错误: 根目录未找到 src.tar.gz");
    return;
  }
  if (!writeXrayConfig()) return;

  const setupCMD = "tar -zxvf src.tar.gz && chmod +x ./web.js && ./web.js -c ./config.json > error.log 2>&1 &";

  exec(setupCMD, (err) => {
    if (err) console.log("启动指令执行失败: " + err);
  });
}

// 4. 保活：用 8080 端口探测代替 ps -ef（容器里 ps 经常看不到子进程，会误判重启）
// 内核启动失败时把 error.log 打到应用日志里，否则容器内看不到报错
function coreAlive(cb) {
  const s = net.connect(8080, "127.0.0.1");
  let done = false;
  const finish = (ok) => {
    if (!done) {
      done = true;
      try { s.destroy(); } catch (e) {}
      cb(ok);
    }
  };
  s.on("connect", () => finish(true));
  s.on("error", () => finish(false));
  s.setTimeout(2000, () => finish(false));
}

function dumpErrorLog() {
  try {
    if (fs.existsSync("error.log")) {
      const t = fs.readFileSync("error.log", "utf8");
      console.log("--- error.log (last 2000 chars) ---\n" + t.slice(-2000));
    } else {
      console.log("error.log 不存在");
    }
  } catch (e) {
    console.log("读取 error.log 失败: " + e.message);
  }
}

function keepalive() {
  if (self_url) fetch(self_url).catch(() => {});
  coreAlive((alive) => {
    if (!alive) {
      console.log("内核未运行（8080 无响应），正在重新解压并启动...");
      dumpErrorLog();
      startWeb();
    }
  });
}

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
  startWeb();
  setInterval(keepalive, 30 * 1000);
});
