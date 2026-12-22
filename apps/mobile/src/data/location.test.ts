/// <reference types="jest" />
import { PermissionStatus } from 'expo-location';
import { locationPermissionError } from './location';

jest.mock('expo-location/next', () => ({
  Location: {}, LocationProfile: {}, LocationProvider: {},
}));

describe('locationPermissionError', () => {
  it('接受 SDK 返回的 granted 布尔状态', () => {
    expect(locationPermissionError({ granted: true, status: PermissionStatus.GRANTED, canAskAgain: true })).toBeNull();
  });

  it('区分可再次申请和只能去系统设置', () => {
    expect(locationPermissionError({ granted: false, status: PermissionStatus.DENIED, canAskAgain: true })).toContain('尚未允许');
    expect(locationPermissionError({ granted: false, status: PermissionStatus.DENIED, canAskAgain: false })).toContain('系统设置');
  });
});
