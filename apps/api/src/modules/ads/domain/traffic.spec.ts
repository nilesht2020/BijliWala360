import { clickEventId, eventObjectId, impressionEventId, isAutomatedAgent, isPrefetch } from './traffic';

describe('ad traffic rules', () => {
  it.each([
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; SM-A156E; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]',
  ])('counts a real browser: %s', (ua) => {
    expect(isAutomatedAgent(ua)).toBe(false);
  });

  it.each([
    undefined,
    ' ',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'AdsBot-Google (+http://www.google.com/adsbot.html)',
    'facebookexternalhit/1.1',
    'WhatsApp/2.23.20.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/140.0.0.0 Safari/537.36',
    'curl/8.4.0',
    'python-requests/2.32',
  ])('ignores automated traffic: %s', (ua) => {
    expect(isAutomatedAgent(ua)).toBe(true);
  });

  it('spots speculative loads', () => {
    expect(isPrefetch({ 'sec-purpose': 'prefetch;prerender' })).toBe(true);
    expect(isPrefetch({ purpose: 'prefetch' })).toBe(true);
    expect(isPrefetch({})).toBe(false);
  });

  it('gives each view and click window its own stable id', () => {
    const view = eventObjectId(impressionEventId('serve-1'));
    expect(eventObjectId(impressionEventId('serve-1')).equals(view)).toBe(true);
    const ids = [
      impressionEventId('serve-1'),
      impressionEventId('serve-2'),
      clickEventId('serve-1', 1),
      clickEventId('serve-1', 2),
    ];
    expect(new Set(ids.map((id) => eventObjectId(id).toHexString())).size).toBe(4);
  });
});
