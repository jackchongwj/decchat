// In-browser stand-in for the ASP.NET Core API + SignalR hub, used only when environment.demo is true.
// It mirrors the real endpoints, payload shapes (PascalCase) and hub events closely enough that the
// unchanged services and components run against it. State lives in localStorage.

import { HttpRequest } from '@angular/common/http';
import {
  createSeed, avatar, colorFor, DEMO_DB_VERSION,
  DemoDb, DemoMember, DemoMessage, DemoRoom, DemoUser,
} from './demo-data';

const STORAGE_KEY = 'decchat-demo-db';
const ACCESS_TOKEN_MINUTES = 15;

export interface DemoResult { status: number; body: any; }
const ok = (body: any = null): DemoResult => ({ status: 200, body });
const fail = (status: number, body: any): DemoResult => ({ status, body });

class HttpError { constructor(public status: number, public body: any) {} }

// ---------------------------------------------------------------- fake JWT

function encode(obj: object): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
}

function decodePayload(token: string | null | undefined): any | null {
  try {
    const part = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(part))));
  } catch {
    return null;
  }
}

export function makeAccessToken(user: DemoUser, expiresInSeconds = ACCESS_TOKEN_MINUTES * 60): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({
      UserId: String(user.UserId), UserName: user.UserName,
      iss: 'chatroom_developer', aud: 'chatroom_users', iat: now, exp: now + expiresInSeconds,
    }),
    'demo-signature',
  ].join('.');
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- fake SignalR hub

type Handler = (...args: any[]) => void;

/** Implements the slice of signalR.HubConnection that SignalRService uses. */
export class DemoHub {
  state: string = 'Disconnected';             // matches signalR.HubConnectionState values
  private handlers = new Map<string, Handler[]>();
  private sticky = new Map<string, any[]>();
  private closeHandlers: Handler[] = [];

  constructor(private backend: DemoBackend) {}

  on(event: string, handler: Handler): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    // Late subscribers still get the initial chat list (the real hub pushes it right after connect).
    const last = this.sticky.get(event);
    if (last) setTimeout(() => handler(...last));
  }

  off(event: string): void { this.handlers.delete(event); }

  onclose(handler: Handler): void { this.closeHandlers.push(handler); }

  start(): Promise<void> {
    this.state = 'Connecting';
    return new Promise(resolve => setTimeout(() => {
      this.state = 'Connected';
      this.backend.hubConnected(this);
      resolve();
    }, 250));
  }

  stop(): Promise<void> {
    this.state = 'Disconnected';
    this.backend.hubStopped(this);
    this.closeHandlers.forEach(h => h(undefined));
    return Promise.resolve();
  }

  invoke(method: string, ..._args: any[]): Promise<any> {
    // CheckUserTyping is broadcast to *other* users only, so there is nothing to echo back.
    return Promise.resolve(method === 'CheckUserTyping' ? undefined : null);
  }

  emit(event: string, ...args: any[]): void {
    (this.handlers.get(event) ?? []).forEach(h => h(...args));
  }

  emitSticky(event: string, ...args: any[]): void {
    this.sticky.set(event, args);
    this.emit(event, ...args);
  }
}

// ---------------------------------------------------------------- backend

const REPLIES = ['Haha nice 😄', 'Got it 👍', 'Sounds good to me!', 'Nice work!', 'Sure thing!', '💯',
  'Let me check and get back to you', 'On my way!', 'LOL 😂', 'Agreed'];
const QUESTION_REPLIES = ['Good question 🤔 let me think', 'Yes, definitely!', 'Hmm, not sure yet', 'I think so!'];

export class DemoBackend {
  db: DemoDb;
  private hub: DemoHub | null = null;
  private replyPending = new Set<number>();

  constructor() {
    this.db = this.load();
  }

  // -------- persistence

  private load(): DemoDb {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (raw) {
        const db = JSON.parse(raw) as DemoDb;
        if (db.version === DEMO_DB_VERSION) return this.dropBlobUrls(db);
      }
    } catch { /* fall through to a fresh seed */ }
    return createSeed();
  }

  /** Uploaded files are blob: URLs that die with the page, so swap them out after a reload. */
  private dropBlobUrls(db: DemoDb): DemoDb {
    for (const m of db.messages) {
      if (m.ResourceUrl.startsWith('blob:')) {
        m.ResourceUrl = '';
        m.Content = m.Content || '📎 (attachment, demo uploads are kept until the page reloads)';
      }
    }
    for (const u of db.users) {
      if (u.ProfilePicture.startsWith('blob:')) u.ProfilePicture = avatar(u.ProfileName, colorFor(u.UserId));
    }
    for (const r of db.rooms) {
      if (r.RoomProfilePic.startsWith('blob:')) r.RoomProfilePic = avatar(r.RoomName, colorFor(r.ChatRoomId + 2));
    }
    return db;
  }

  private save(): void {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.db)); } catch { /* storage full or unavailable */ }
  }

  reset(): void {
    this.db = createSeed();
    this.save();
  }

  // -------- hub lifecycle

  createHub(): DemoHub {
    return new DemoHub(this);
  }

  hubConnected(hub: DemoHub): void {
    this.hub = hub;
    const me = this.userFromToken(localStorage.getItem('accessToken'));
    if (me) hub.emitSticky('Chatlist', this.chatlistFor(me.UserId));
  }

  hubStopped(hub: DemoHub): void {
    if (this.hub === hub) this.hub = null;
  }

  private emit(event: string, ...args: any[]): void {
    this.hub?.emit(event, ...args);
  }

  /** Lets the demo banner expire the current access token to show the renewal flow. */
  expiredTokenForCurrentUser(): string | null {
    const me = this.userFromToken(localStorage.getItem('accessToken'), true);
    return me ? makeAccessToken(me, -60) : null;
  }

  // -------- lookups

  private user(id: number): DemoUser | undefined {
    return this.db.users.find(u => u.UserId === id);
  }

  private userFromToken(token: string | null, ignoreExpiry = false): DemoUser | null {
    const payload = decodePayload(token);
    if (!payload) return null;
    if (!ignoreExpiry && payload.exp * 1000 < Date.now()) return null;
    const user = this.user(Number(payload.UserId));
    return user && !user.IsDeleted ? user : null;
  }

  private activeMembers(roomId: number): DemoMember[] {
    return this.db.members.filter(m => m.ChatRoomId === roomId && !m.IsDeleted);
  }

  private membership(roomId: number, userId: number): DemoMember | undefined {
    return this.db.members.find(m => m.ChatRoomId === roomId && m.UserId === userId && !m.IsDeleted);
  }

  private room(roomId: number): DemoRoom {
    const room = this.db.rooms.find(r => r.ChatRoomId === roomId);
    if (!room) throw new HttpError(404, 'Chat room not found.');
    return room;
  }

  private chatlistEntry(room: DemoRoom, forUserId: number): any {
    const mine = this.membership(room.ChatRoomId, forUserId);
    const initiator = this.user(room.InitiatedBy);
    const base = {
      ChatRoomId: room.ChatRoomId,
      UserChatRoomId: mine?.UserChatRoomId ?? 0,
      RoomType: room.RoomType,
      InitiatedBy: room.InitiatedBy,
      InitiatorProfileName: initiator?.ProfileName ?? '',
      SelectedUsers: [],
    };
    if (room.RoomType) {
      return { ...base, ChatRoomName: room.RoomName, ProfileName: '', ProfilePicture: room.RoomProfilePic, UserId: forUserId, IsOnline: false };
    }
    const other = this.db.members
      .filter(m => m.ChatRoomId === room.ChatRoomId && m.UserId !== forUserId)
      .map(m => this.user(m.UserId)!)[0];
    return {
      ...base, ChatRoomName: other.ProfileName, ProfileName: other.ProfileName,
      ProfilePicture: other.ProfilePicture, UserId: other.UserId, IsOnline: other.IsOnline,
    };
  }

  chatlistFor(userId: number): any[] {
    return this.db.members
      .filter(m => m.UserId === userId && !m.IsDeleted)
      .map(m => this.chatlistEntry(this.room(m.ChatRoomId), userId));
  }

  private messageView(m: DemoMessage): any {
    const member = this.db.members.find(x => x.UserChatRoomId === m.UserChatRoomId)!;
    const sender = this.user(member.UserId)!;
    return {
      MessageId: m.MessageId, Content: m.Content, UserChatRoomId: m.UserChatRoomId, TimeStamp: m.TimeStamp,
      ResourceUrl: m.ResourceUrl, IsDeleted: m.IsDeleted, ChatRoomId: member.ChatRoomId,
      UserId: sender.UserId, ProfileName: sender.ProfileName, ProfilePicture: sender.ProfilePicture,
    };
  }

  private memberView(roomId: number, userId: number): any {
    const u = this.user(userId)!;
    return { ChatRoomId: roomId, UserId: u.UserId, ProfileName: u.ProfileName, ProfilePicture: u.ProfilePicture };
  }

  private publicUser(u: DemoUser): any {
    return { UserId: u.UserId, UserName: u.UserName, ProfileName: u.ProfileName, ProfilePicture: u.ProfilePicture, IsDeleted: u.IsDeleted };
  }

  // -------- mutations shared by several endpoints

  private addRoom(name: string, isGroup: boolean, initiator: number, memberIds: number[]): DemoRoom {
    const id = Math.max(0, ...this.db.rooms.map(r => r.ChatRoomId)) + 1;
    const room: DemoRoom = {
      ChatRoomId: id, RoomName: name, RoomType: isGroup, InitiatedBy: initiator,
      RoomProfilePic: isGroup ? avatar(name, colorFor(id + 2)) : '',
    };
    this.db.rooms.push(room);
    memberIds.forEach(uid => this.addMember(id, uid));
    return room;
  }

  private addMember(roomId: number, userId: number): DemoMember {
    const existing = this.db.members.find(m => m.ChatRoomId === roomId && m.UserId === userId);
    if (existing) { existing.IsDeleted = false; return existing; }
    const member: DemoMember = {
      UserChatRoomId: Math.max(0, ...this.db.members.map(m => m.UserChatRoomId)) + 1,
      ChatRoomId: roomId, UserId: userId, IsDeleted: false,
    };
    this.db.members.push(member);
    return member;
  }

  private addMessage(roomId: number, userId: number, content: string, resourceUrl = ''): any {
    const member = this.membership(roomId, userId);
    if (!member) throw new HttpError(400, 'You are not a member of this chat room.');
    const msg: DemoMessage = {
      MessageId: Math.max(0, ...this.db.messages.map(m => m.MessageId)) + 1,
      Content: content, UserChatRoomId: member.UserChatRoomId,
      TimeStamp: new Date().toISOString(), ResourceUrl: resourceUrl, IsDeleted: false,
    };
    this.db.messages.push(msg);
    this.save();
    const view = this.messageView(msg);
    this.emit('UpdateMessage', view);
    return view;
  }

  private acceptFriendship(senderId: number, receiverId: number, me: number): any {
    const existing = this.db.rooms.find(r => !r.RoomType
      && this.db.members.some(m => m.ChatRoomId === r.ChatRoomId && m.UserId === senderId)
      && this.db.members.some(m => m.ChatRoomId === r.ChatRoomId && m.UserId === receiverId));
    const room = existing ?? this.addRoom('', false, senderId, [senderId, receiverId]);
    if (existing) { this.addMember(room.ChatRoomId, senderId); this.addMember(room.ChatRoomId, receiverId); }
    this.save();
    const entry = this.chatlistEntry(room, me);
    this.emit('UpdatePrivateChatlist', entry);
    return entry;
  }

  /** Someone in the room "types" and answers, so the real-time side of the UI can be seen. */
  private simulateReply(roomId: number, me: DemoUser, sentText: string, sentFile: File | null): void {
    if (this.replyPending.has(roomId)) return;
    const others = this.activeMembers(roomId).map(m => this.user(m.UserId)!).filter(u => u.UserId !== me.UserId);
    if (!others.length) return;
    const replier = others[Math.floor(Math.random() * others.length)];

    let text: string;
    if (sentFile) text = sentFile.type.startsWith('image/') ? 'Nice pic! 📸' : 'Thanks, got the file 📎';
    else if (/\b(hi|hello|hey)\b/i.test(sentText)) text = `Hey ${me.ProfileName.split(' ')[0]}! 👋`;
    else if (sentText.includes('?')) text = QUESTION_REPLIES[Math.floor(Math.random() * QUESTION_REPLIES.length)];
    else text = REPLIES[Math.floor(Math.random() * REPLIES.length)];

    this.replyPending.add(roomId);
    setTimeout(() => this.emit('UserTyping', roomId, true, replier.ProfileName), 900);
    setTimeout(() => {
      this.replyPending.delete(roomId);
      this.emit('UserTyping', roomId, false, replier.ProfileName);
      if (this.membership(roomId, replier.UserId)) this.addMessage(roomId, replier.UserId, text);
    }, 2600);
  }

  // -------- HTTP entry point

  async handle(req: HttpRequest<any>, path: string): Promise<DemoResult> {
    try {
      return await this.route(req, path);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.body);
      console.error('[demo backend]', e);
      return fail(500, 'An unexpected error occurred.');
    }
  }

  private async route(req: HttpRequest<any>, path: string): Promise<DemoResult> {
    const key = `${req.method} ${path}`.toLowerCase();
    const q = (name: string) => {
      const match = req.params.keys().find(k => k.toLowerCase() === name.toLowerCase());
      return match ? req.params.get(match) ?? '' : '';
    };
    const b = (name: string) => {
      const body = req.body ?? {};
      const match = Object.keys(body).find(k => k.toLowerCase() === name.toLowerCase());
      return match ? body[match] : undefined;
    };

    // ---- endpoints that do not need an access token
    switch (key) {
      case 'post auth/login': {
        const user = this.db.users.find(u => !u.IsDeleted
          && u.UserName.toLowerCase() === String(b('username') ?? '').toLowerCase());
        if (!user || user.Password !== b('password')) return fail(401, 'Invalid username or password.');
        // Single-session: a new login revokes the user's other refresh tokens.
        for (const [token, uid] of Object.entries(this.db.sessions)) if (uid === user.UserId) delete this.db.sessions[token];
        const refresh = randomToken();
        this.db.sessions[refresh] = user.UserId;
        this.save();
        return ok({ AccessToken: makeAccessToken(user), RefreshToken: refresh, Message: 'Login successful!' });
      }
      case 'post auth/register': {
        const username = String(b('username') ?? '').trim();
        const profileName = String(b('profilename') ?? '').trim() || username;
        if (!username || !b('password')) return fail(400, 'Invalid request data');
        if (this.db.users.some(u => u.UserName.toLowerCase() === username.toLowerCase())) {
          return fail(409, 'This username is unavailable');
        }
        const id = Math.max(...this.db.users.map(u => u.UserId)) + 1;
        this.db.users.push({
          UserId: id, UserName: username, ProfileName: profileName, Password: b('password'),
          ProfilePicture: avatar(profileName, colorFor(id)), IsDeleted: false, IsOnline: true,
        });
        this.save();
        return ok({ Message: 'Registration successful!' });
      }
      case 'post auth/logout': {
        const refresh = req.headers.get('X-Refresh-Token');
        if (refresh) delete this.db.sessions[refresh];
        this.save();
        return ok({ Message: 'Logout successful' });
      }
      case 'post token/renewtoken': {
        const uid = this.db.sessions[req.headers.get('X-Refresh-Token') ?? ''];
        const user = uid ? this.user(uid) : undefined;
        if (!user || user.IsDeleted) return fail(401, 'Invalid refresh token.');
        console.info('[demo backend] access token renewed using the refresh token');
        return ok({ AccessToken: makeAccessToken(user) });
      }
      case 'post token/validaterefreshtoken': {
        const uid = this.db.sessions[req.headers.get('X-Refresh-Token') ?? ''];
        return uid ? ok() : fail(401, 'Invalid refresh token.');
      }
    }

    // ---- everything else sits behind the token-validation middleware
    const auth = req.headers.get('Authorization') ?? '';
    const me = this.userFromToken(auth.replace(/^Bearer\s+/i, ''));
    if (!me) return fail(401, 'Access token is missing or expired.');

    switch (key) {
      case 'post auth/passwordchange': {
        if (b('currentpassword') !== me.Password) return fail(401, 'Current password entered is incorrect.');
        me.Password = b('newpassword');
        this.save();
        return ok({ Message: 'Password changed successfully.' });
      }

      // ---------- Users
      case 'get users/search': {
        const term = q('profileName').trim().toLowerCase();
        if (!term) return fail(400, { ErrorMessage: 'Profile Name Cannot Be Empty' });
        return ok(this.db.users
          .filter(u => !u.IsDeleted && u.UserId !== me.UserId && u.ProfileName.toLowerCase().includes(term))
          .map(u => {
            const f = this.db.friends.find(x => (x.Status === 1 || x.Status === 2)
              && ((x.SenderId === me.UserId && x.ReceiverId === u.UserId) || (x.SenderId === u.UserId && x.ReceiverId === me.UserId)));
            return { UserId: u.UserId, UserName: u.UserName, ProfileName: u.ProfileName, ProfilePicture: u.ProfilePicture, Status: f?.Status ?? 0 };
          }));
      }
      case 'get users/retrievechatlistbyuser':
        return ok(this.chatlistFor(me.UserId));
      case 'get users/friendrequest':
        return ok(this.db.friends
          .filter(f => f.ReceiverId === me.UserId && f.Status === 1)
          .map(f => this.user(f.SenderId)!).filter(u => !u.IsDeleted).map(u => this.publicUser(u)));
      case 'get users/userdetails':
        return ok({ ...this.publicUser(me), HashedPassword: '', Salt: '' });
      case 'post users/updateprofilename': {
        const name = String(b('newprofilename') ?? '').trim();
        if (!name) return fail(400, 'Invalid request data');
        me.ProfileName = name;
        this.save();
        this.emit('ReceiveUserProfileUpdate', { UserId: me.UserId, ProfileName: name });
        return ok();
      }
      case 'post users/updateprofilepicture': {
        const file = (req.body as FormData).get('file') as File | null;
        if (!file || !file.size) return fail(400, 'File is not provided or empty.');
        if (file.size > 7 * 1024 * 1024) return fail(400, 'The file is too large. Please upload an image that is 7MB or smaller.');
        if (!file.type.startsWith('image/')) return fail(400, 'The uploaded file is not a valid image.');
        me.ProfilePicture = URL.createObjectURL(file);
        this.save();
        this.emit('ReceiveUserProfileUpdate', { UserId: me.UserId, ProfilePicture: me.ProfilePicture });
        return ok({ Message: 'Profile picture updated successfully.' });
      }
      case 'post users/userdeletion': {
        me.IsDeleted = true;
        for (const [token, uid] of Object.entries(this.db.sessions)) if (uid === me.UserId) delete this.db.sessions[token];
        this.save();
        return ok();
      }

      // ---------- Friends
      case 'post friends/addfriend': {
        const receiverId = Number(b('receiverid'));
        const receiver = this.user(receiverId);
        if (!receiver || receiver.IsDeleted) return fail(404, 'User not found.');
        const exists = this.db.friends.some(f => (f.Status === 1 || f.Status === 2)
          && ((f.SenderId === me.UserId && f.ReceiverId === receiverId) || (f.SenderId === receiverId && f.ReceiverId === me.UserId)));
        if (exists) return fail(400, { ErrorMessage: 'Friend Has Added Before' });
        const request = { RequestId: this.db.friends.length + 1, SenderId: me.UserId, ReceiverId: receiverId, Status: 1 };
        this.db.friends.push(request);
        this.save();
        this.emit('UpdateSearchResults', receiverId);
        // The other "person" accepts a few seconds later and says hello.
        setTimeout(() => {
          if (request.Status !== 1) return;
          request.Status = 2;
          const entry = this.acceptFriendship(me.UserId, receiverId, me.UserId);
          this.emit('UpdateSearchResultsAfterAccept', receiverId);
          setTimeout(() => {
            if (this.membership(entry.ChatRoomId, receiverId)) {
              this.addMessage(entry.ChatRoomId, receiverId, `Hi ${me.ProfileName.split(' ')[0]}! Thanks for adding me 👋`);
            }
          }, 1500);
        }, 3000);
        return ok({ Message: 'Friend Request send successfully' });
      }
      case 'post friends/updatefriendrequest': {
        const senderId = Number(b('senderid'));
        const status = Number(b('status'));
        const request = this.db.friends.find(f => f.SenderId === senderId && f.ReceiverId === me.UserId && f.Status === 1);
        if (!request) return fail(404, 'Friend request not found.');
        request.Status = status;
        this.save();
        if (status === 2) {
          const entry = this.acceptFriendship(senderId, me.UserId, me.UserId);
          this.emit('UpdateSearchResultsAfterAccept', senderId);
          return ok([entry]);
        }
        this.emit('UpdateSearchResultsAfterReject', senderId);
        return ok(1);
      }
      case 'post friends/deletefriend': {
        const roomId = Number(b('chatroomid'));
        const ids = [Number(b('userid1')), Number(b('userid2'))];
        const other = ids.find(id => id !== me.UserId) ?? ids[1];
        this.db.friends = this.db.friends.filter(f => !(ids.includes(f.SenderId) && ids.includes(f.ReceiverId)));
        this.db.members.filter(m => m.ChatRoomId === roomId).forEach(m => m.IsDeleted = true);
        this.save();
        this.emit('DeleteFriend', other);
        return ok(1);
      }

      // ---------- Chat rooms
      case 'get chatroom/groupmembers': {
        const roomId = Number(q('chatRoomID'));
        return ok(this.activeMembers(roomId).map(m => this.memberView(roomId, m.UserId)));
      }
      case 'post chatroom/createnewgroup': {
        const name = String(b('roomname') ?? '').trim();
        const selected: number[] = (b('selectedusers') ?? []).map(Number);
        if (!name || !selected.length) return fail(400, 'Invalid request data');
        const memberIds = Array.from(new Set([me.UserId, ...selected]));
        const room = this.addRoom(name, true, me.UserId, memberIds);
        this.save();
        this.emit('NewGroupCreated', memberIds.map(id => this.chatlistEntry(room, id)));
        setTimeout(() => this.addMessage(room.ChatRoomId, selected[0], `Hey everyone 👋 thanks for creating "${name}"`), 2500);
        return ok({ Message: 'Group created successfully' });
      }
      case 'post chatroom/addmemberstogroup': {
        const roomId = Number(b('chatroomid'));
        const selected: number[] = (b('selectedusers') ?? []).map(Number);
        const room = this.room(roomId);
        selected.forEach(id => this.addMember(roomId, id));
        this.save();
        this.emit('UserAdded', selected.map(id => ({ ...this.chatlistEntry(room, id), ...this.memberView(roomId, id) })));
        return ok({ Message: 'User added successfully' });
      }
      case 'post chatroom/removefromgroup': {
        const roomId = Number(q('chatRoomID'));
        const removed = Number(q('removedUserId'));
        if (this.room(roomId).InitiatedBy !== me.UserId) return fail(400, { ErrorMessage: 'Only admin is allowed to remove user.' });
        const member = this.membership(roomId, removed);
        if (member) member.IsDeleted = true;
        this.save();
        this.emit('UserRemoved', roomId, removed);
        return ok({ Message: 'User removed successfully' });
      }
      case 'post chatroom/quitgroup': {
        const roomId = Number(q('chatRoomID'));
        const room = this.room(roomId);
        const member = this.membership(roomId, me.UserId);
        if (member) member.IsDeleted = true;
        this.emit('QuitGroup', roomId, me.UserId);
        const remaining = this.activeMembers(roomId);
        if (room.InitiatedBy === me.UserId && remaining.length) {
          room.InitiatedBy = remaining[0].UserId;
          this.emit('UpdateInitiatedBy', roomId, room.InitiatedBy);
        }
        this.save();
        return ok({ Message: 'Quit group successfully' });
      }
      case 'post chatroom/updategroupname': {
        const roomId = Number(b('chatroomid'));
        const name = String(b('newgroupname') ?? '').trim();
        if (!name) return fail(400, 'Invalid request data');
        this.room(roomId).RoomName = name;
        this.save();
        this.emit('ReceiveGroupProfileUpdate', { ChatRoomId: roomId, GroupName: name });
        return ok();
      }
      case 'post chatroom/updategrouppicture': {
        const form = req.body as FormData;
        const file = form.get('file') as File | null;
        const roomId = Number(form.get('id'));
        if (!file || !file.size) return fail(400, 'File is not provided or empty.');
        if (file.size > 7 * 1024 * 1024) return fail(400, 'The file is too large. Please upload an image that is 7MB or smaller.');
        if (!file.type.startsWith('image/')) return fail(400, 'The uploaded file is not a valid image.');
        const url = URL.createObjectURL(file);
        this.room(roomId).RoomProfilePic = url;
        this.save();
        this.emit('ReceiveGroupProfileUpdate', { ChatRoomId: roomId, GroupPicture: url });
        return ok({ Message: 'Group picture updated successfully.' });
      }

      // ---------- Messages
      case 'post messages/addmessage': {
        const form = req.body as FormData;
        let message: any;
        try { message = JSON.parse(String(form.get('message'))); } catch { return fail(400, 'The message content could not be parsed.'); }
        const file = form.get('file') as File | null;
        // Keep the file name at the end of the URL: the message view picks image/video/doc rendering by extension.
        const resourceUrl = file ? `${URL.createObjectURL(file)}#${encodeURIComponent(file.name)}` : '';
        const roomId = Number(message.ChatRoomId);
        this.addMessage(roomId, me.UserId, String(message.Content ?? ''), resourceUrl);
        this.simulateReply(roomId, me, String(message.Content ?? ''), file);
        return ok();
      }
      case 'get messages/getmessage': {
        const roomId = Number(q('ChatRoomId'));
        const fromId = Number(q('MessageId'));
        const memberIds = new Set(this.db.members.filter(m => m.ChatRoomId === roomId).map(m => m.UserChatRoomId));
        const list = this.db.messages
          .filter(m => memberIds.has(m.UserChatRoomId) && !m.IsDeleted && (fromId === 0 || m.MessageId <= fromId))
          .sort((x, y) => y.TimeStamp.localeCompare(x.TimeStamp) || y.MessageId - x.MessageId)
          .slice(0, 30);
        return ok(list.map(m => this.messageView(m)));
      }
      case 'post messages/editmessage': {
        const msg = this.db.messages.find(m => m.MessageId === Number(b('messageid')));
        if (!msg) return fail(404, 'Message not found.');
        msg.Content = String(b('content') ?? '');
        this.save();
        this.emit('EditMessage', this.messageView(msg));
        return ok();
      }
      case 'post messages/deletemessage': {
        const msg = this.db.messages.find(m => m.MessageId === Number(q('MessageId')));
        if (!msg) return ok(0);
        msg.IsDeleted = true;
        this.save();
        this.emit('DeleteMessage', msg.MessageId);
        return ok(1);
      }
      case 'get messages/gettotalsearchmessage': {
        const roomId = Number(q('ChatRoomId'));
        const term = q('searchValue').toLowerCase();
        const memberIds = new Set(this.db.members.filter(m => m.ChatRoomId === roomId).map(m => m.UserChatRoomId));
        return ok(term ? this.db.messages.filter(m => memberIds.has(m.UserChatRoomId) && !m.IsDeleted
          && m.Content.toLowerCase().includes(term)).length : 0);
      }
    }

    return fail(404, `Demo backend has no handler for ${req.method} ${path}`);
  }
}

let instance: DemoBackend | null = null;

/** One shared instance for the interceptor, the SignalR service and the demo banner (created on first use). */
export function demoBackend(): DemoBackend {
  return instance ??= new DemoBackend();
}
