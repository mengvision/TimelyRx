# TimelyRx

TimelyRx 是一个日历式吃药记录 Web App，用于记录每天的用药时间、药量和阶段性检查指标。它面向个人或家庭使用，默认采用本地 SQLite 数据库，适合部署在 NAS、小型服务器或个人电脑上长期运行。

## 功能

- 日历视图：按日期查看每天是否已吃药、吃了哪些药、药量和具体时间。
- 用药记录：支持创建药品，记录每次吃药的药名、药量、单位、时间和备注。
- 未服药提示：当天没有用药记录时，在首页给出醒目提示，帮助用户及时补记或确认。
- 检查指标：可维护血压、血糖、肝肾功能等检查指标，并在特定日期录入指标值。
- 趋势折线图：针对检查指标生成时间序列折线图，观察指标变化趋势。
- 药量辅助分析：在检查指标折线图的相邻两个时间点之间展示该时间段内的用药总量，方便对照用药与指标变化。
- 本地数据存储：默认使用 SQLite，数据文件保存在项目的 `data` 目录中，便于备份和迁移。

## 技术栈

- Next.js App Router：提供前端页面和后端 API。
- React：构建交互式日历、表单和统计面板。
- TypeScript：约束页面、API 和数据访问代码。
- Prisma：定义数据模型并访问数据库。
- SQLite + better-sqlite3：本地轻量级持久化存储。
- Recharts：绘制检查指标折线图。
- Tailwind CSS：快速构建响应式界面样式。

## 数据模型

核心数据包括：

- `Medication`：药品名称、默认剂量、单位和备注。
- `DoseRecord`：某一天某个时间点的用药记录，包含药量、单位和备注。
- `HealthMetric`：检查指标定义，例如空腹血糖、收缩压、ALT 等。
- `MetricRecord`：检查指标在某个日期的记录值。

## 本地开发

```bash
npm install
npm run prisma:generate
npm run db:migrate
npm run dev
```

启动后访问 `http://localhost:3000`。

## 生产构建

```bash
npm run build
npm run start
```

生产环境默认监听 `3000` 端口，可通过 `PORT` 环境变量调整。

## 部署方式

### 方式一：普通 Node.js 部署

1. 在服务器安装 Node.js 20 或更高版本。
2. 上传项目代码，并执行 `npm install`。
3. 设置数据库路径，例如：

```bash
DATABASE_URL="file:./data/timelyrx.db"
```

4. 初始化数据库并构建应用：

```bash
npm run prisma:generate
npm run db:migrate
npm run build
```

5. 启动服务：

```bash
npm run start
```

### 方式二：NAS 部署

适合群晖、威联通或其他能运行 Node.js 的 NAS：

1. 将项目放到 NAS 的应用目录。
2. 将 `data` 目录映射到可备份的位置。
3. 使用任务计划、PM2 或 NAS 自带服务管理器运行 `npm run start`。
4. 定期备份 `data/timelyrx.db`。

### 方式三：Docker 部署

项目已提供 `Dockerfile`。推荐使用 Docker Compose，并将 SQLite 数据库目录挂载为持久化目录：

```yaml
services:
  timelyrx:
    build: .
    container_name: timelyrx
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: "file:/app/data/timelyrx.db"
      NODE_ENV: "production"
    volumes:
      - ./data:/app/data
```

启动：

```bash
docker compose up -d --build
```

启动后访问 `http://服务器 IP:3000`。容器启动时会自动执行 `prisma migrate deploy`，首次启动会在 `./data/timelyrx.db` 创建 SQLite 数据库。

## 备份建议

SQLite 数据库文件位于 `data/timelyrx.db`。建议定期备份整个 `data` 目录，尤其是在长期记录用药和检查指标后。

## 注意事项

TimelyRx 只用于个人记录和趋势观察，不能替代医生诊断或治疗建议。任何用药调整都应咨询专业医生。
