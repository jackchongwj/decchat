// Demo build: no backend. Requests to these URLs never leave the browser;
// they are answered by src/app/Demo/ (kept in the same /api/ shape the AuthInterceptor expects).
export const environment = {
    apiBaseUrl : '/api/',
    hubBaseUrl : '/chatHub',
    demo: true
};
