# OpenCLI · 大圣

`masszhou/OpenCLI` 的 `main` 跟踪上游。`dasheng` 保留定制和验证。部署选择固定的源码 tag，例如 `dasheng-2.2.0-1`，同时从可信记录核对完整 commit SHA。这里的 2.2.0 是 CLI 基线，最后一位是本分支修订号。Chrome 扩展基线为 1.0.29。不要混用普通版 CLI、桌面 App、商店扩展或旧版大圣扩展。

## 在新机器安装

按 macOS 编写。需要 Git、Bash、tar、Node.js 和 npm、桌面版 Chrome。首版构建使用 Node 26.14.0、npm 11.21.3。Linux 的默认 Chrome 目录也有支持，尚未实机验收。首次下载依赖需要访问 npm 仓库，缓存齐全时可设 `npm_config_offline=true`。

### 1. 选择版本，构建并检查

在新的目录执行以下命令。先核对 SHA 和脚本，再开始构建。保留现有开发目录和旧安装。

```bash
git clone --branch dasheng-2.2.0-1 --single-branch https://github.com/masszhou/OpenCLI.git OpenCLI-Dasheng
cd OpenCLI-Dasheng
git rev-parse HEAD
git status --short
```

```bash
bash scripts/dasheng/install.sh
build="$HOME/.local/share/opencli-dasheng/builds/$(git rev-parse HEAD)"
node "$build/scripts/dasheng/integrity.mjs"
printf '%s\n' "$build/extension"
```

安装器从干净的 Git 提交导出源码，在临时 HOME 里用两份锁文件运行 `npm ci --ignore-scripts`。只显式执行仓库的构建和检查，重新生成的扩展后台代码和适配器清单必须与提交一致。完成后留下独立的运行时、生产依赖、未打包扩展、`SOURCE`、`TOOLCHAIN` 和 `BUILD.sha256`。不会替换已有版本、修改 PATH、自动配对或启动浏览器。

构建会执行本地依赖提供的编译器和测试工具。合入上游前审阅锁文件、依赖来源、构建脚本、扩展权限与生成文件。校验表覆盖安装目录的文件和链接，排除自身和可变的 `config/`。它能发现相对安装时的变化，无法认证发布者，也无法抵御能同时修改校验器和清单的本地进程。

### 2. 只在大圣加载扩展

1. 若有旧版，先使用旧版自己的命令停止 daemon，例如旧安装的 `opencli daemon stop`。关闭可能自动拉起旧版的应用。新旧版共用本地端口 19825。
2. 在 Chrome 里新建或选中唯一名为“大圣”的专用个人资料。无需把其他机器的 Google 数据、Cookie 或配置文件复制过来。
3. 在该窗口打开 `chrome://extensions`，开启开发者模式，选择“加载已解压的扩展程序”，选上一步输出的绝对路径。macOS 选择目录时可按 Cmd+Shift+G 粘贴隐藏目录。不要选源码中的 extension 目录。
4. 核对扩展名为“OpenCLI · 大圣”，ID 为 `bnplbcpjdgiplbkbabkgkneffajdgmfa`。只在该个人资料启用。点击扩展图标，在弹窗复制八位 **Profile**，即使 daemon 离线也能读取。让 Chrome 保存设置，必要时完全退出 Chrome。
5. 在同一终端执行配对，按提示输入刚复制的码。码不进入命令行历史。使用自定义 Chrome 数据根目录时，可将包含 `Local State` 的绝对目录作为配对程序的第一个参数。

```bash
node "$build/scripts/dasheng/pair.mjs"
```

配对只检查本机 Chrome 资料名称及该扩展的安装记录，不需要站点登录。它验证目标唯一、扩展目录、启用状态和唯一允许的扩展 ID。浏览器内部编号可以是 Default、Profile 17 等。相同配对可以重复执行，冲突时停止。实际绑定只写入本版本 `config/` 下的 `dasheng.profile`、`browser-profiles.json`。不要提交、分享或跨机复制这些文件。

### 3. 启动并验收

重新打开大圣 Chrome。以下命令仅使用本次构建的入口。在新终端需重新设置上面的 `build` 变量。

```bash
cli="$build/scripts/dasheng/cli.mjs"
"$cli" daemon restart
"$cli" profile list
```

等待几秒后应只有 `dasheng` 一条记录，`connected` 为 true，扩展 ID 和 Profile 与大圣弹窗一致。若命令提示另一个版本在运行，先通过旧入口停止它。若显示未连接，核对扩展是否启用、Profile 码和加载目录是否正确。若误输码、重装或清空扩展数据导致码变化，先停本版 daemon，将本版 config 目录下的两个绑定文件移到仓库外的私有备份目录，保留 config.json，重新执行配对。不要直接改码或放宽白名单。

需要命令名时可创建一个独立链接，已存在时先检查其目标。不要覆盖已有 opencli。定时执行时保证 PATH 可以找到本次构建配套的 node，或显式使用 node 绝对路径执行 cli.mjs。

```bash
mkdir -p "$HOME/.local/bin"
ln -s "$cli" "$HOME/.local/bin/opencli-dasheng"
"$HOME/.local/bin/opencli-dasheng" profile list
```

连接成功后，分别在大圣登录需要的网站。可用以下只读搜索手工验证小红书。原始 JSON 可能含作者字段和带参数的站点链接，不要提交或写入共享日志。出现登录提示或验证码时暂停并手工处理。

```bash
"$cli" xiaohongshu search '杜塞 出闲置' --publish-time week --sort latest --limit 5 -f json --site-session ephemeral
```

## 验证边界与复测

- 只使用上面的启动入口。它固定独立配置目录、禁用更新提示、拒绝外部 CDP 和其他 Profile 选择，检查已运行 daemon 的源码版本与配对状态。直接执行内部 JS、桌面 App、第三方适配器和其他本机程序不在启动器的保护范围内。
- daemon 要求唯一扩展白名单，注册和路由时核对本机配对码。大圣专用路径为 `/dasheng/ext` 和 `/dasheng/command`。Chrome 的公钥和 Profile 码用于识别和防误接。用户必须从正确的弹窗取码。这些值不能证明本机进程可信，也不能限制网站权限。不要向容器、局域网或公网转发控制端口。
- 安装时用临时 HOME、随机回环端口、模拟的 Chrome 配置和 WebSocket 客户端，驱动真实 CLI 和 daemon。检查非配对、错误来源、普通版混接、断线回退、配置漂移及正确配对的命令往返。上游面向通用多 Profile 的 E2E 使用旧协议，与本分支专用协议不兼容。每次换机还需要完成上面的 Chrome 实机验收。
- 开发时在独立 checkout 复测。安装脚本还会比对两个生成文件并检查生产依赖下的 CLI 版本。以下命令中的 npm test 使用临时 HOME，保留各测试独立指定配置路径的能力。

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm --prefix extension ci --ignore-scripts --no-audit --no-fund
npm --prefix extension run typecheck
npm --prefix extension run build
npm run check
git diff --exit-code -- cli-manifest.json extension/dist/background.js
( unset OPENCLI_CONFIG_DIR OPENCLI_CACHE_DIR; export HOME="$(mktemp -d)"; npm test && node --import tsx --test scripts/dasheng/*.test.mjs )
```

## 合入上游和回退

在保留完整分支的开发仓库中更新 main。按需将已经审阅的 main 合入 dasheng，保留历史。检查冲突时尤其注意 daemon、扩展握手、CLI 传输路径、Profile 码格式、安装生命周期、锁文件和 CI 触发条件。不要把本分支的专用提交反向推到 main。

```bash
git fetch origin --tags
git switch main
git merge --ff-only origin/main
git switch dasheng
git merge --ff-only origin/dasheng
git merge --no-ff main
```

完成复测、干净构建和目标机器验收后，再为选定提交创建新的带注释源码 tag。已有 tag 不移动，不使用上游发版工作流的 v* 或 ext-v* 命名。记录 tag、完整 SHA 和工具链版本。升级或回退时用当前入口停止 daemon，移除当前已加载的扩展，加载目标版本的 extension，核对 Profile 并按需重新配对，再切换命令入口。保留站点登录的方式是在原机器上继续使用同一专用个人资料。其他机器需要独立登录。
