export type ImageAssets = Record<string, string>;
export const IMAGE_ASSETS: ImageAssets = {
  logo_light: '/branding/mbongo-logo.png', logo_dark: '/branding/mbongo-logo.png',
  cadeco_light: '/branding/cadeco-logo.png', cadeco_dark: '/branding/cadeco-white.svg',
  favicon: '/branding/mbongo-logo.png', app_icon: '/branding/mbongo-logo.png',
  splash_logo: '/branding/mbongo-logo.png', splash_bg: '/branding/splash-background.svg',
  og_image: '/branding/mbongo-logo.png',
  onboard_1: '/branding/mbongo-logo.png', onboard_2: '/branding/intro-account.svg',
  onboard_3: '/branding/intro-transfer.svg', onboard_4: '/branding/intro-payments.svg',
  onboard_5: '/branding/intro-security.svg',
};
export type IntroSlide = { id: number; title: string; subtitle: string; imageUrl: string; order: number };
export type OnboardConfig = { slides: IntroSlide[]; showOnEveryLaunch: boolean; showSkipButton: boolean };
export const ONBOARD_CONFIG: OnboardConfig = {
  slides: [
    { id: 1, title: 'Votre argent, votre liberté', subtitle: 'La banque mobile CADECO au bout de vos doigts — gérez vos finances en CDF et USD, partout en RDC, 24 h/24.', imageUrl: IMAGE_ASSETS.onboard_1, order: 1 },
    { id: 2, title: 'Ouvert en 5 minutes', subtitle: 'Un numéro de téléphone suffit pour créer votre compte. Vérification KYC rapide, zéro paperasse.', imageUrl: IMAGE_ASSETS.onboard_2, order: 2 },
    { id: 3, title: 'Envoyez partout au Congo', subtitle: "CDF ou USD vers n’importe quel numéro mobile — vos proches reçoivent en quelques secondes.", imageUrl: IMAGE_ASSETS.onboard_3, order: 3 },
    { id: 4, title: 'Payez toutes vos factures', subtitle: 'Airtime, eau, électricité, câble TV, paiement marchand par QR — une seule appli pour tout.', imageUrl: IMAGE_ASSETS.onboard_4, order: 4 },
    { id: 5, title: 'Sécurité de niveau bancaire', subtitle: 'PIN chiffré, biométrie, alertes SMS en temps réel et vérification KYC pour chaque transaction.', imageUrl: IMAGE_ASSETS.onboard_5, order: 5 },
  ], showOnEveryLaunch: false, showSkipButton: true,
};
export type SplashConfig = { bgColor: string; duration: string; animation: string; tagline: string; logoUrl: string; ownerLogoUrl: string };
export const SPLASH_CONFIG: SplashConfig = { bgColor: '#031C4A', duration: '3', animation: 'fade', tagline: 'Votre banque de proximité', logoUrl: IMAGE_ASSETS.splash_logo, ownerLogoUrl: IMAGE_ASSETS.cadeco_dark };

export function imageAssets(value: ImageAssets): ImageAssets {
  return { ...IMAGE_ASSETS, ...Object.fromEntries(Object.entries(value ?? {}).filter(([, v]) => typeof v === 'string' && v.trim())) };
}
export function onboardConfig(value: OnboardConfig): OnboardConfig {
  const legacy = Array.isArray(value?.slides) && value.slides.length === 3 && value.slides.every(slide => !slide.imageUrl) && value.slides.map(slide => slide.title).join('|') === "Envoyez de l'argent|Payez vos factures|Votre wallet digital";
  const slides = Array.isArray(value?.slides) && value.slides.length && !legacy ? value.slides : ONBOARD_CONFIG.slides;
  return { ...ONBOARD_CONFIG, ...value, slides: slides.map((slide, index) => ({ ...slide, imageUrl: slide.imageUrl?.trim() || ONBOARD_CONFIG.slides[index % 5].imageUrl })) };
}
