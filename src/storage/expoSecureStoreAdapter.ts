import * as SecureStore from 'expo-secure-store';
import { SecretStoragePort } from '../domain/ports';

export class ExpoSecureStoreAdapter implements SecretStoragePort {
  async getSecret(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  }

  async setSecret(key: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(key, value);
  }

  async deleteSecret(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(key);
  }
}
