import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { provideRouter } from '@angular/router';

import { AppComponent } from './app.component';
import { SiteVisitTrackerService } from '@wm/web/data-access/site-visits';

describe('AppComponent (shell with NavigationManagerComponent)', () => {
  let component: AppComponent;
  let fixture: ComponentFixture<AppComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        {
          provide: SiteVisitTrackerService,
          useValue: { track: jest.fn() },
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the app', () => {
    expect(component).toBeTruthy();
  });

  it('should render NavigationManagerComponent placeholder', () => {
    const host: HTMLElement = fixture.nativeElement;

    const nav = host.querySelector('wm-navigation-manager');
    expect(nav).not.toBeNull();
  });
});
