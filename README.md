# CRM Platform

**A self-hosted, extensible customer relationship management platform.**

CRM Platform brings customer information, sales operations, team collaboration, and business workflows into a configurable workspace. It is built for organizations that want control over their data, deployment, and integrations.

پلتفرم مدیریت ارتباط با مشتری، با پشتیبانی از زبان فارسی و رابط راست‌به‌چپ.

## Capabilities

- **Customer management:** contacts, companies, opportunities, and customizable records.
- **Configurable workspaces:** custom objects and fields, table and board views, filters, and dashboards.
- **Business automation:** workflows, tasks, notifications, and integrations.
- **Developer extensibility:** application development, REST and GraphQL APIs, and MCP tools.
- **Access control:** workspace isolation, roles, permissions, and record-level access.
- **Localization:** Persian and other supported languages, with right-to-left interface support.
- **Self-hosting:** deploy on infrastructure managed by your organization.

Availability of optional integrations depends on the deployment configuration and the approved release.

## Architecture

The repository is a TypeScript monorepo managed with Nx and Yarn.

| Area | Technology |
| --- | --- |
| Web application | React, Jotai, Linaria |
| API and background workers | NestJS, BullMQ |
| Data and caching | PostgreSQL, Redis |
| Localization | Lingui |
| Build and development | Node.js, TypeScript, Nx, Yarn |

## Local development

Use the Node.js version specified in [`.nvmrc`](.nvmrc) and the repository-managed Yarn version. Configure the required local database, Redis, and application environment before starting the services.

From the repository root:

```sh
yarn install --immutable
yarn start
```

Keep development and production environments separate. Configure only the service endpoints and credentials supplied by your organization. Never commit secrets or connect a development instance to production data.

## Project documentation

- [Documentation](docs/)
- [CRM feature delivery protocol](docs/CRM_FEATURE_DELIVERY_PROTOCOL.md)
- [Repository development guidelines](AGENTS.md)
- [Project recovery and development history](CRM-PLATFORM-RECOVERY.md)

## License

The repository contains code under the GNU Affero General Public License v3.0 (AGPLv3), MIT-licensed packages, and separately commercially licensed files. See [LICENSE](LICENSE) and the applicable package and file notices for the complete terms and copyright attribution. This README does not change any licensing terms or grant access to separately licensed capabilities.
