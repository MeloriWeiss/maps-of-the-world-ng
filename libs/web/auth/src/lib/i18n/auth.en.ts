import type { AUTH_RU } from './auth.ru';

/** Английские подписи интерфейса раздела auth; пользовательский контент не переводится. */
export const AUTH_EN = {
  'auth.registration': 'Registration',
  'auth.name': 'Name',
  'auth.enterYourName': 'Enter your name',
  'auth.emailAddress': 'Email address',
  'auth.enterYourEmailAddress': 'Enter your email address',
  'auth.password': 'Password',
  'auth.enterYourPassword': 'Enter your password',
  'auth.iAgreeToThePrivacyPolicy': 'I agree to the privacy policy',
  'auth.personalDataConsent': 'I consent to the processing of my personal data',
  'auth.consentLoading': 'Loading the consent document…',
  'auth.consentReload': 'Retry loading the consent document',
  'auth.consentDocument': 'Consent text',
  'auth.privacyDocument': 'Privacy policy',
  'auth.acceptTermsPrefix': 'By clicking “Sign up”, I accept the',
  'auth.termsDocument': 'terms of use',
  'auth.validation.personalDataConsent.required':
    'Consent to personal data processing is required to register',
  'auth.signUp': 'Sign up',
  'auth.alreadyHaveAnAccount': 'Already have an account? ',
  'auth.logIn': 'Log in',
  'auth.welcomeBack': 'Welcome back!',
  'auth.keepMeSignedIn': 'Keep me signed in',
  'auth.doNotHaveAnAccount': 'Do not have an account? ',
} satisfies Readonly<Record<keyof typeof AUTH_RU, string>>;
