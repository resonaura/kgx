/* SPDX-License-Identifier: Apache-2.0. */
export interface MobilePermission {
  readonly granted: boolean;
  readonly canAskAgain: boolean;
  readonly ios?: { readonly status: number };
}

export interface MobileNoticeResponse {
  readonly actionIdentifier: string;
  readonly notification: {
    readonly request: {
      readonly identifier: string;
      readonly content: { readonly data?: unknown };
    };
  };
}

export interface MobileNotifications {
  readonly DEFAULT_ACTION_IDENTIFIER: string;
  readonly AndroidImportance?: { readonly DEFAULT: number };
  readonly IosAuthorizationStatus?: { readonly PROVISIONAL: number; readonly EPHEMERAL: number };
  getPermissionsAsync(): Promise<MobilePermission>;
  requestPermissionsAsync(): Promise<MobilePermission>;
  setNotificationChannelAsync?(
    id: string,
    channel: { name: string; importance: number },
  ): Promise<unknown>;
  setNotificationCategoryAsync?(
    id: string,
    actions: { identifier: string; buttonTitle: string }[],
  ): Promise<unknown>;
  scheduleNotificationAsync(request: {
    identifier: string;
    content: {
      title: string;
      body?: string;
      data: Record<string, string>;
      categoryIdentifier?: string;
    };
    trigger: null | { channelId: string };
  }): Promise<string>;
  cancelScheduledNotificationAsync(id: string): Promise<void>;
  dismissNotificationAsync(id: string): Promise<void>;
  addNotificationResponseReceivedListener(listener: (response: MobileNoticeResponse) => void): {
    remove(): void;
  };
}
