# dsh-task-summary

DSH Web 插件：在 `dsh-better-sidebar` 右侧栏中提供一个「任务总览」Tab，用于记录和管理当前工作区的并行任务。

## 功能

- 右侧栏任务总览 Tab：标题、状态、完成事项、下一步、最近历史
- 点击圆圈可快速切换完成 / 未完成状态
- 手动新增任务
- AI 可直接读写任务：
  - `task_summary_update`：新增或更新任务
  - `task_summary_reorder`：调整任务显示顺序
- 数据持久化到 `~/.dsh/task-summary.json`
- 按工作区隔离，跟随当前 DSH 会话 cwd 自动切换
- 未完成/进行中/已暂停/已完成自动排序

## 安装

### 正式安装

```powershell
dsh plugin --profile web add dsh-task-summary
```

### 本地开发安装

```powershell
dsh plugin --profile web add link:C:\Users\Solanine\dsh-plugins\dsh-task-summary
```

## 使用

安装并重启 DSH Web 后，在 `dsh-better-sidebar` 的“+”菜单中找到：

```text
📋 任务总览
```

可以手工新增任务；也可以直接对 AI 说：

> 记录任务：V8 逆向设计，已完成梯度验证，下一步跑消融实验。

AI 会调用 `task_summary_update` 写入任务，UI 会自动刷新。

## API

```text
GET    /api/task-summary
POST   /api/task-summary/update
POST   /api/task-summary/reorder
POST   /api/task-summary/delete
```

可选 `?ws=<工作区路径>` 按工作区过滤。

## 目录结构

```text
dsh-task-summary/
├── package.json
├── cordis.patch.yml
├── lib/index.js       # Host：API + AI 工具
├── client.js          # Client：better-sidebar Tab
├── README.md
└── LICENSE
```

## License

MIT
