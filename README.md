# DecChat — Real-time Chat Application

A full-stack real-time chat app with one-to-one and group chats, friend requests, file and image
messages, and profile management.

![DecChat group chat with a conversation list and messages](docs/chat.webp)

| Layer     | Stack |
| --------- | ----- |
| Frontend  | Angular 17, ng-zorro-antd, SignalR client, SSR-ready |
| Backend   | ASP.NET Core 8 Web API, SignalR hub, Dapper with SQL Server stored procedures, EF Core migrations |
| Auth      | JWT access tokens and rotating refresh tokens, IP rate limiting |
| Infra     | Redis (caching), RabbitMQ (message queue), Azure Blob Storage (images and files), MongoDB (error logs) |
| CI        | Azure Pipelines (build and publish for both apps) |
| Tests     | xUnit and Moq (77 controller and service tests), Karma and Jasmine |

```
decchat/
├── backend/    ASP.NET Core solution: API, SignalR hub, stored procedures, tests  → see backend/README.md
└── frontend/   Angular client: pages, services, guards, interceptor             → see frontend/README.md
```

## Try it without a backend
The frontend has a **demo mode** that replaces the API and SignalR hub with an in-browser mock
(sample users, chats, simulated replies, and the real auth/token-renewal flow), so it runs as plain static files:

```bash
cd frontend && npm install && npm run start:demo    # sign in as demo / demo1234
```
The demo runs only the Angular frontend; the ASP.NET Core backend is not needed (and cannot run on browser-based
sandboxes such as StackBlitz). The mock mirrors the backend's endpoints, payloads and hub events, and the backend
code is in [`backend/`](backend). To try it online without installing anything:
[open the frontend in StackBlitz](https://stackblitz.com/github/jackchongwj/decchat/tree/main/frontend?startScript=start:demo).

See [frontend/README.md](frontend/README.md#demo-mode-no-backend-needed) for how it works.

## Features
- Register and log in, with salted password hashing and server-side validation
- Friend search, friend requests and friend list
- Private and group chats: create a group, add or remove members, quit, rename, change picture
- Real-time messaging over SignalR: send, edit and delete messages, attach files and images, paginated history and search
- Profile: change display name, profile picture and password; delete account

## Running locally
Backend (needs .NET 8 SDK and SQL Server; Redis, RabbitMQ, Azure Blob (or Azurite) and MongoDB
are needed only for the features that use them):
```bash
cd backend/ChatroomB-Backend
# fill in the placeholders in appsettings.json (or use dotnet user-secrets)
dotnet ef database update          # tables; stored procedures live in StoredProcedure/
dotnet run
dotnet test ../ChatroomB-Backend.sln
```

Frontend (Node 18+):
```bash
cd frontend
npm install
npm start          # http://localhost:4200, API base URL in src/environments/
```

## Notes
- Credentials, connection strings and cloud resource names in `appsettings.json` are placeholders.
- 75 of 77 backend tests pass. The 2 failures (`MessageControllerTest.AddMessage_ShouldPublishMessage_...`
  and `UserServiceTest.UpdateProfileName_CallsExpectedMethods`) are SignalR mock expectations
  that no longer match the service code.
