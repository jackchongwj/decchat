import { Injectable } from '@angular/core';
import {
  HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse,
} from '@angular/common/http';
import { defer, mergeMap, Observable, of, throwError, timer } from 'rxjs';
import { environment } from '../../environments/environment';
import { demoBackend } from './demo-backend';

/**
 * Demo mode only: answers every API call from the in-browser DemoBackend instead of the network.
 * Registered after AuthInterceptor, so the real token attach/renew logic still runs on every request.
 */
@Injectable()
export class DemoInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const base = environment.apiBaseUrl;
    if (!req.url.startsWith(base)) {
      return next.handle(req);
    }
    const path = req.url.slice(base.length).split('?')[0];
    const latency = 120 + Math.random() * 250;   // feel like a real round trip

    return timer(latency).pipe(
      mergeMap(() => defer(() => demoBackend().handle(req, path))),
      mergeMap(result => result.status < 400
        ? of(new HttpResponse({ status: result.status, body: result.body, url: req.url }))
        : throwError(() => new HttpErrorResponse({
            status: result.status, error: result.body, url: req.url,
            statusText: result.status === 401 ? 'Unauthorized' : 'Error',
          }))),
    );
  }
}
