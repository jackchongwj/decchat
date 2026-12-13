# DecChat — Backend

ASP.NET Core 8 API and SignalR hub for **DecChat**, a full-stack real-time chat application with
one-to-one and group chats, friend requests, file and image messages, and profile management.

**Frontend:** [`../frontend`](../frontend), an Angular 17 client.

## Stack
| Concern        | Technology |
| -------------- | ---------- |
| API            | ASP.NET Core 8 Web API, Swagger |
| Real-time      | SignalR (`Hubs/ChatHub.cs`): messages, group updates, online status |
| Data access    | Dapper calling SQL Server stored procedures (`StoredProcedure/`), EF Core migrations for the schema |
| Auth           | JWT access tokens, rotating refresh tokens, salted password hashing, IP rate limiting |
| Infrastructure | Redis (caching), RabbitMQ (message publishing), Azure Blob Storage (images and files), MongoDB (error logs) |
| Testing        | xUnit and Moq: 77 controller and service tests |
| CI             | Azure Pipelines: restore, build, publish |

## Architecture
```
Controllers/  ->  Service/  ->  Repository/  ->  SQL Server stored procedures
     |               |
  Hubs/ChatHub   Redis / RabbitMQ / Blob / Mongo
Middleware/  TokenValidationMiddleware, ExceptionHandlingMiddleware
Utils/       AuthUtils (hashing, salts), TokenUtils (JWT create/validate)
```
Controllers: `Auth`, `Token`, `Users`, `Friends`, `ChatRoom`, `Messages`.

## Running locally
Requires the .NET 8 SDK and SQL Server. Redis, RabbitMQ, Azure Blob Storage (or Azurite) and
MongoDB are needed only for the features that use them.
```bash
cd ChatroomB-Backend
# fill in the placeholders in appsettings.json (or use `dotnet user-secrets`)
dotnet ef database update      # schema; then run the scripts in StoredProcedure/
dotnet run                     # https://localhost:7184, Swagger at /swagger
dotnet test ../ChatroomB-Backend.sln
```

> 75 of 77 tests pass. The 2 failures (`MessageControllerTest.AddMessage_ShouldPublishMessage_...`
> and `UserServiceTest.UpdateProfileName_CallsExpectedMethods`) have SignalR mock expectations
> that no longer match the service code.
