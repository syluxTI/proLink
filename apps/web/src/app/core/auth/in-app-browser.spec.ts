import { detectInAppBrowser, devicePlatform, escapeHatchUrl } from './in-app-browser';

const INSTAGRAM_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 335.0.0.32.100 (iPhone15,3; iOS 17_5; pt_BR; pt-BR; scale=3.00; 1290x2796; 583171174)';
const INSTAGRAM_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.71 Mobile Safari/537.36 Instagram 335.0.0.32.100 Android';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.71 Mobile Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

describe('detectInAppBrowser', () => {
  it('flags the Instagram browser on both platforms', () => {
    expect(detectInAppBrowser(INSTAGRAM_IOS)?.name).toBe('Instagram');
    expect(detectInAppBrowser(INSTAGRAM_ANDROID)?.name).toBe('Instagram');
  });

  it('flags the other social in-app browsers', () => {
    expect(detectInAppBrowser('... FBAN/FBIOS;FBAV/470.0 ...')?.name).toBe('Facebook');
    expect(detectInAppBrowser('... musical_ly_34.5.0 BytedanceWebview/d8a21c6')?.name).toBe('TikTok');
    expect(detectInAppBrowser('... LinkedInApp/9.29.0')?.name).toBe('LinkedIn');
    expect(detectInAppBrowser('... Line/14.6.1')?.name).toBe('LINE');
  });

  it('flags a bare Android WebView', () => {
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36')?.id).toBe('webview');
  });

  it('leaves real browsers alone', () => {
    expect(detectInAppBrowser(CHROME_ANDROID)).toBeNull();
    expect(detectInAppBrowser(SAFARI_IOS)).toBeNull();
    expect(detectInAppBrowser('')).toBeNull();
  });
});

describe('devicePlatform', () => {
  it('separates android, ios and desktop', () => {
    expect(devicePlatform(INSTAGRAM_ANDROID)).toBe('android');
    expect(devicePlatform(INSTAGRAM_IOS)).toBe('ios');
    expect(devicePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('other');
  });
});

describe('escapeHatchUrl', () => {
  it('builds an intent url that lands on Chrome and falls back to the same page', () => {
    const url = escapeHatchUrl('https://loopgate.app/entrar?next=%2Fpainel', 'android');
    expect(url).toContain('intent://loopgate.app/entrar?next=%2Fpainel');
    expect(url).toContain('package=com.android.chrome');
    expect(url).toContain('S.browser_fallback_url=https%3A%2F%2Floopgate.app%2Fentrar%3Fnext%3D%252Fpainel');
  });

  it('hands iOS the safari scheme', () => {
    expect(escapeHatchUrl('https://loopgate.app/entrar', 'ios')).toBe('x-safari-https://loopgate.app/entrar');
  });

  it('has no escape hatch on desktop', () => {
    expect(escapeHatchUrl('https://loopgate.app/entrar', 'other')).toBeNull();
  });
});
