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
  'auth.signUp': 'Sign up',
  'auth.alreadyHaveAnAccount': 'Already have an account? ',
  'auth.logIn': 'Log in',
  'auth.welcomeBack': 'Welcome back!',
  'auth.keepMeSignedIn': 'Keep me signed in',
  'auth.doNotHaveAnAccount': 'Do not have an account? ',
} satisfies Readonly<Record<keyof typeof AUTH_RU, string>>;
