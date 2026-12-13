# DecChat — Frontend

Angular client for **DecChat**, a full-stack real-time chat application with one-to-one and group
chats, friend requests, file and image messages, and profile management.

**Backend:** [`../backend`](../backend), an ASP.NET Core 8 API with a SignalR hub.

## Stack
- Angular 17 (SSR-ready) with the ng-zorro-antd UI library
- `@microsoft/signalr` for real-time messaging
- JWT auth with an HTTP interceptor that renews tokens, and route guards
- Karma and Jasmine unit tests; Azure Pipelines build

## Features
- Register, log in and log out, with session expiry handling
- Friend search, friend requests and friend list
- Chat list, private and group chats: create a group, add or remove members, rename, change picture, quit
- Real-time messages: send, edit and delete, file, image and video attachments, paginated history and search
- Profile: display name, profile picture, change password, delete account

## Project structure
```
src/app/
├── Pages/            Login, register and main chat pages
├── Chatlist/         Conversation list
├── ChatRoomMessage/  Message view and composer
├── AddFriend/  CreateGroup/  UserProfile/  ChangePassword/
├── Services/         API and SignalR services
├── Guards/           AuthGuard
├── Interceptor/      AuthInterceptor (attaches tokens, renews on 401)
└── Models/           DTOs and view models
```

## Demo mode (no backend needed)
A build of this app that runs entirely in the browser:

```bash
npm run start:demo     # dev server
npm run build:demo     # static files in dist/demo/browser, host anywhere (relative paths, hash routing)
```

- `src/app/Demo/` replaces the backend with an in-browser mock. `DemoInterceptor` answers the REST
  calls and `DemoHub` stands in for the SignalR connection. Both mirror the real endpoints, payloads and hub
  events, so the real services, guards and components run unchanged.
- `DemoInterceptor` runs **after** the real `AuthInterceptor`, so the token attach/renew logic is exercised:
  the banner's **Expire token** button swaps in an expired access token, and the next request
  gets a 401, is renewed with the refresh token, and is retried.
- Simulated activity: friends show "is typing" and reply, a sent friend request is accepted
  after a few seconds, and new groups get a welcome message.
- Sign in as `demo` / `demo1234`. State is kept in `localStorage`; **Reset demo** restores the seed data.
- Only these existing files changed for it: the `environments/` files (a `demo` flag), `app.module.ts`
  (providers, used only in the demo build), `app.component.html` (the banner) and `SignalRService.buildConnection`.

## Running locally
Requires Node 18+ and the backend running on `https://localhost:7184`.
```bash
npm install
npm start        # http://localhost:4200
npm test
```
API and hub URLs are set in `src/environments/`.
