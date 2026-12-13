import { Component } from '@angular/core';
import { NgIf } from '@angular/common';
import { NzMessageService } from 'ng-zorro-antd/message';
import { environment } from '../../environments/environment';
import { demoBackend } from './demo-backend';
import { DEMO_PASSWORD, DEMO_USERNAME } from './demo-data';

/** Small floating panel shown only in the demo build. */
@Component({
  selector: 'app-demo-banner',
  standalone: true,
  imports: [NgIf],
  template: `
    <div class="demo-banner" *ngIf="isDemo && open">
      <span class="pill">DEMO</span>
      <span class="text">
        Sample data, runs in your browser · sign in as <b>{{ username }}</b> / <b>{{ password }}</b>
      </span>
      <button type="button" (click)="expireToken()" title="Replace the access token with an expired one; the next API call goes through the refresh-token flow">
        Expire token
      </button>
      <button type="button" (click)="reset()">Reset demo</button>
      <button type="button" class="close" (click)="open = false" aria-label="Hide demo banner">×</button>
    </div>
  `,
  styles: [`
    .demo-banner {
      position: fixed; left: 50%; top: 10px; transform: translateX(-50%); z-index: 2000;
      display: flex; align-items: center; gap: 8px; white-space: nowrap;
      max-width: calc(100vw - 24px); overflow-x: auto; padding: 5px 8px 5px 10px; border-radius: 8px;
      background: rgba(20, 24, 33, 0.92); color: #f0f2f5; font-size: 12px;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
    }
    .pill { background: #faad14; color: #141821; font-weight: 700; font-size: 11px; padding: 2px 8px; border-radius: 999px; }
    button {
      border: 1px solid rgba(255, 255, 255, 0.3); background: transparent; color: inherit;
      border-radius: 6px; padding: 2px 8px; font-size: 12px; cursor: pointer;
    }
    button:hover { background: rgba(255, 255, 255, 0.12); }
    .close { border: none; font-size: 16px; padding: 0 6px; }
  `],
})
export class DemoBannerComponent {
  readonly isDemo = !!(environment as { demo?: boolean }).demo;
  readonly username = DEMO_USERNAME;
  readonly password = DEMO_PASSWORD;
  open = true;

  constructor(private message: NzMessageService) {}

  expireToken(): void {
    const expired = demoBackend().expiredTokenForCurrentUser();
    if (!expired) {
      this.message.info('Sign in first, then try this.');
      return;
    }
    localStorage.setItem('accessToken', expired);
    this.message.success('Access token expired. The next API call gets a 401, renews the token and retries. Check the console.');
  }

  reset(): void {
    demoBackend().reset();
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    location.reload();
  }
}
