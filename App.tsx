// File: WhatsAppSaver/App.tsx

import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  FlatList, 
  TouchableOpacity, 
  StyleSheet, 
  Alert,
  Switch,
  Modal,
  Dimensions,
  StatusBar,
  NativeModules,
  DeviceEventEmitter,
  PermissionsAndroid,
  Platform,
  Linking,
  AppState,
  Image
} from 'react-native';

const { width, height } = Dimensions.get('window');

// Get the native module
const { FileObserverModule } = NativeModules;

// Simple icon components using Unicode symbols
const PlayIcon = ({ size = 24, color = '#fff' }) => (
  <Text style={{ fontSize: size, color }}>▶️</Text>
);

const SettingsIcon = ({ size = 24, color = '#fff' }) => (
  <Text style={{ fontSize: size, color }}>⚙️</Text>
);

const TrashIcon = ({ size = 16, color = '#ff4444' }) => (
  <Text style={{ fontSize: size, color }}>🗑️</Text>
);

const FolderIcon = ({ size = 24, color = '#fff' }) => (
  <Text style={{ fontSize: size, color }}>📁</Text>
);

const DownloadIcon = ({ size = 64, color = '#666' }) => (
  <Text style={{ fontSize: size, color }}>📥</Text>
);

const EyeIcon = ({ size = 24, color = '#666' }) => (
  <Text style={{ fontSize: size, color }}>👁️</Text>
);

const ClockIcon = ({ size = 12, color = '#666' }) => (
  <Text style={{ fontSize: size, color }}>⏰</Text>
);

const RefreshIcon = ({ size = 20, color = '#4CAF50' }) => (
  <Text style={{ fontSize: size, color }}>🔄</Text>
);

interface MediaItem {
  id: string;
  name: string;
  type: 'image' | 'video';
  path: string;
  size: string;
  createdAt: Date;
  expiresAt: Date;
}

const WhatsAppSaverApp = () => {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [savedMedia, setSavedMedia] = useState<MediaItem[]>([]);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [hasPermissions, setHasPermissions] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Check permissions and load saved files on app load
  useEffect(() => {
    checkPermissionsAndLoad();
    
    // Set up periodic permission checking for Android 15
    if (Platform.OS === 'android' && Platform.Version >= 30) {
      const interval = setInterval(() => {
        checkPermissionsAndLoad();
      }, 3000); // Check every 3 seconds
      
      // Clean up after 30 seconds
      const timeout = setTimeout(() => {
        clearInterval(interval);
      }, 30000);
      
      return () => {
        clearInterval(interval);
        clearTimeout(timeout);
      };
    }
  }, []);

  // Set up file observer listener
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'onFileCreated',
      handleNewFile
    );

    return () => subscription.remove();
  }, []);

  // Clean up expired media every minute
  useEffect(() => {
    const interval = setInterval(() => {
      cleanupExpiredMedia();
    }, 60000); // Check every minute

    return () => clearInterval(interval);
  }, [savedMedia]);

  // Listen for app state changes to recheck permissions when user returns from settings
  useEffect(() => {
    const handleAppStateChange = (nextAppState: string) => {
      if (nextAppState === 'active' && !hasPermissions) {
        // User returned to app, recheck permissions
        setTimeout(() => {
          checkPermissionsAndLoad();
        }, 1000);
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [hasPermissions]);

  const checkPermissionsAndLoad = async () => {
    setIsLoading(true);
    try {
      // Check permissions using native module
      const hasNativePermissions = await FileObserverModule.checkPermissions();
      setHasPermissions(hasNativePermissions);
      
      if (hasNativePermissions) {
        // Load existing saved files
        await loadSavedFiles();
      }
    } catch (error) {
      console.error('Error checking permissions:', error);
      setHasPermissions(false);
    } finally {
      setIsLoading(false);
    }
  };

  const requestPermissions = async () => {
    if (Platform.OS === 'android') {
      try {
        if (Platform.Version >= 30) {
          // Android 11+ - Need to request MANAGE_EXTERNAL_STORAGE
          Alert.alert(
            'Storage Permission Required',
            'This app needs "All files access" permission to monitor WhatsApp media.\n\nSteps:\n1. Tap "Open Settings"\n2. Find "WhatsApp Saver" in the list\n3. Enable "All files access"\n4. Return to the app',
            [
              { text: 'Cancel' },
              { 
                text: 'Open Settings', 
                onPress: async () => {
                  try {
                    // Try multiple methods to open settings
                    const settingsUrl = 'android.settings.MANAGE_APP_ALL_FILES_ACCESS_PERMISSION';
                    
                    // Method 1: Try direct intent
                    await Linking.sendIntent('android.settings.MANAGE_ALL_FILES_ACCESS_PERMISSION');
                  } catch (error1) {
                    try {
                      // Method 2: Try app-specific intent
                      await Linking.openURL('android.settings.MANAGE_APP_ALL_FILES_ACCESS_PERMISSION');
                    } catch (error2) {
                      try {
                        // Method 3: Open general app settings
                        await Linking.openSettings();
                      } catch (error3) {
                        Alert.alert(
                          'Cannot Open Settings',
                          'Please manually go to:\nSettings > Apps > WhatsApp Saver > Permissions > Files and media > Allow access to manage all files',
                          [{ text: 'OK' }]
                        );
                      }
                    }
                  }
                  
                  // Check permissions after a delay
                  setTimeout(async () => {
                    await checkPermissionsAndLoad();
                  }, 2000);
                }
              }
            ]
          );
        } else {
          // Android 10 and below
          const granted = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
            PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
          ]);

          const allPermissionsGranted = Object.values(granted).every(
            permission => permission === PermissionsAndroid.RESULTS.GRANTED
          );

          setHasPermissions(allPermissionsGranted);

          if (allPermissionsGranted) {
            await loadSavedFiles();
          } else {
            Alert.alert(
              'Permissions Required',
              'This app needs storage permissions to monitor and save WhatsApp media files.',
              [{ text: 'OK' }]
            );
          }
        }
      } catch (err) {
        console.warn('Permission request failed:', err);
        setHasPermissions(false);
      }
    } else {
      setHasPermissions(true);
    }
  };

  const loadSavedFiles = async () => {
    try {
      const files = await FileObserverModule.getSavedFiles();
      const mediaItems: MediaItem[] = files.map((file: any) => ({
        id: file.path,
        name: file.name,
        type: file.type,
        path: file.path,
        size: formatFileSize(file.size),
        createdAt: new Date(file.lastModified),
        expiresAt: new Date(file.lastModified + 3 * 24 * 60 * 60 * 1000) // 3 days from creation
      }));

      setSavedMedia(mediaItems);
    } catch (error) {
      console.error('Error loading saved files:', error);
    }
  };

  const toggleMonitoring = async () => {
    if (!hasPermissions) {
      Alert.alert(
        'Permissions Required',
        'Please grant storage permissions to use this feature.',
        [
          { text: 'Cancel' },
          { text: 'Grant', onPress: requestPermissions }
        ]
      );
      return;
    }

    try {
      setIsLoading(true);
      
      if (!isMonitoring) {
        // Start monitoring
        const result = await FileObserverModule.startWatching();
        setIsMonitoring(true);
        Alert.alert('Success', `WhatsApp media monitoring started!\n\n${result}`);
      } else {
        // Stop monitoring
        await FileObserverModule.stopWatching();
        setIsMonitoring(false);
        Alert.alert('Stopped', 'WhatsApp media monitoring stopped.');
      }
    } catch (error) {
      console.error('Error toggling monitoring:', error);
      Alert.alert('Error', `Failed to toggle monitoring: ${error.message || error}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewFile = async (eventData: any) => {
    try {
      console.log('New file detected:', eventData);
      
      const newMediaItem: MediaItem = {
        id: eventData.path,
        name: eventData.name,
        type: eventData.type,
        path: eventData.path,
        size: formatFileSize(eventData.size),
        createdAt: new Date(eventData.timestamp),
        expiresAt: new Date(eventData.timestamp + 3 * 24 * 60 * 60 * 1000) // 3 days from now
      };

      setSavedMedia(prevMedia => {
        // Check if file already exists
        const exists = prevMedia.some(item => item.path === newMediaItem.path);
        if (exists) {
          return prevMedia;
        }
        return [newMediaItem, ...prevMedia];
      });
      
      // Show notification
      Alert.alert(
        'Media Saved!',
        `${eventData.type === 'video' ? 'Video' : 'Image'} has been saved: ${eventData.name}`,
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error handling new file:', error);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const cleanupExpiredMedia = async () => {
    const now = new Date();
    const expiredItems = savedMedia.filter(item => item.expiresAt <= now);
    
    if (expiredItems.length > 0) {
      // Delete actual files from storage
      for (const item of expiredItems) {
        try {
          await FileObserverModule.deleteFile(item.path);
          console.log(`Deleted expired file: ${item.path}`);
        } catch (error) {
          console.error(`Error deleting file ${item.path}:`, error);
        }
      }

      // Remove expired items from state
      setSavedMedia(prevMedia => 
        prevMedia.filter(item => item.expiresAt > now)
      );

      Alert.alert(
        'Cleanup Complete',
        `${expiredItems.length} expired media file(s) have been automatically deleted.`,
        [{ text: 'OK' }]
      );
    }
  };

  const formatTimeRemaining = (expiresAt: Date): string => {
    const now = new Date();
    const timeLeft = expiresAt.getTime() - now.getTime();
    const daysLeft = Math.floor(timeLeft / (1000 * 60 * 60 * 24));
    const hoursLeft = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    
    if (timeLeft <= 0) {
      return 'Expired';
    } else if (daysLeft > 0) {
      return `${daysLeft}d ${hoursLeft}h`;
    } else if (hoursLeft > 0) {
      return `${hoursLeft}h`;
    } else {
      return 'Expiring soon';
    }
  };

  const deleteMedia = async (id: string) => {
    Alert.alert(
      'Delete Media',
      'Are you sure you want to delete this media?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            const itemToDelete = savedMedia.find(item => item.id === id);
            if (itemToDelete) {
              try {
                await FileObserverModule.deleteFile(itemToDelete.path);
                setSavedMedia(savedMedia.filter(item => item.id !== id));
              } catch (error) {
                console.error('Error deleting file:', error);
                Alert.alert('Error', 'Failed to delete file');
              }
            }
          }
        }
      ]
    );
  };

  const refreshFiles = async () => {
    if (hasPermissions) {
      setIsLoading(true);
      await loadSavedFiles();
      setIsLoading(false);
    }
  };

  const viewMedia = (media: MediaItem) => {
    setSelectedMedia(media);
    setModalVisible(true);
  };

  const renderMediaItem = ({ item }: { item: MediaItem }) => {
    const isVideo = item.type === 'video';
    const timeRemaining = formatTimeRemaining(item.expiresAt);
    const isExpiringSoon = item.expiresAt.getTime() - new Date().getTime() < 1000 * 60 * 60 * 24; // Less than 1 day
    const isExpired = item.expiresAt <= new Date();

    if (viewMode === 'grid') {
      return (
        <TouchableOpacity 
          style={[styles.gridItem, isExpired && styles.expiredItem]}
          onPress={() => viewMedia(item)}
        >
          <View style={styles.mediaContainer}>
            {isVideo ? (
              <View style={styles.videoPlaceholder}>
                <Image
                  source={{ uri: `file://${item.path}` }}
                  style={styles.videoThumbnail}
                  onError={() => console.log('Error loading video thumbnail:', item.path)}
                />
                <View style={styles.playIconOverlay}>
                  <PlayIcon size={32} color="#fff" />
                </View>
              </View>
            ) : (
              <Image
                source={{ uri: `file://${item.path}` }}
                style={styles.imagePreview}
                resizeMode="cover"
                onError={() => console.log('Error loading image:', item.path)}
              />
            )}
            
            <View style={styles.mediaOverlay}>
              <Text style={styles.mediaType}>{item.type.toUpperCase()}</Text>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => deleteMedia(item.id)}
              >
                <TrashIcon size={16} color="#ff4444" />
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={styles.mediaInfo}>
            <Text style={styles.mediaName} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.mediaSize}>{item.size}</Text>
            <View style={styles.expiryInfo}>
              <ClockIcon size={12} color={isExpired ? '#ff4444' : isExpiringSoon ? '#ff4444' : '#666'} />
              <Text style={[
                styles.expiryText, 
                (isExpiringSoon || isExpired) && styles.expiringSoon
              ]}>
                {timeRemaining}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      );
    } else {
      return (
        <TouchableOpacity 
          style={[styles.listItem, isExpired && styles.expiredItem]}
          onPress={() => viewMedia(item)}
        >
          <View style={styles.listMediaIcon}>
            {isVideo ? (
              <View style={styles.listVideoContainer}>
                <Image
                  source={{ uri: `file://${item.path}` }}
                  style={styles.listVideoThumbnail}
                  onError={() => console.log('Error loading video thumbnail:', item.path)}
                />
                <View style={styles.listPlayIcon}>
                  <PlayIcon size={16} color="#fff" />
                </View>
              </View>
            ) : (
              <Image
                source={{ uri: `file://${item.path}` }}
                style={styles.listImageThumbnail}
                resizeMode="cover"
                onError={() => console.log('Error loading image:', item.path)}
              />
            )}
          </View>
          
          <View style={styles.listMediaInfo}>
            <Text style={styles.listMediaName}>{item.name}</Text>
            <Text style={styles.listMediaDetails}>{item.size} • {timeRemaining}</Text>
          </View>
          
          <TouchableOpacity
            style={styles.listDeleteBtn}
            onPress={() => deleteMedia(item.id)}
          >
            <TrashIcon size={20} color="#ff4444" />
          </TouchableOpacity>
        </TouchableOpacity>
      );
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar backgroundColor="#1a1a1a" barStyle="light-content" />
      
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>WhatsApp Saver</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={refreshFiles}
            disabled={isLoading}
          >
            <RefreshIcon size={24} color={isLoading ? "#666" : "#4CAF50"} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.viewModeBtn}
            onPress={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
          >
            <FolderIcon size={24} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.settingsBtn}>
            <SettingsIcon size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Status Card */}
      <View style={styles.statusCard}>
        <View style={styles.statusInfo}>
          <View style={styles.statusIndicator}>
            <View style={[styles.statusDot, { backgroundColor: isMonitoring ? '#4CAF50' : '#ff4444' }]} />
            <Text style={styles.statusText}>
              {isMonitoring ? 'Monitoring Active' : 'Monitoring Stopped'}
            </Text>
          </View>
          <Text style={styles.mediaCount}>
            {savedMedia.length} files saved
            {!hasPermissions && ' • Permissions required'}
            {isLoading && ' • Loading...'}
          </Text>
        </View>
        
        <Switch
          value={isMonitoring}
          onValueChange={toggleMonitoring}
          trackColor={{ false: '#333', true: '#4CAF50' }}
          thumbColor={isMonitoring ? '#fff' : '#666'}
          disabled={!hasPermissions || isLoading}
        />
      </View>

      {/* Permission Warning */}
      {!hasPermissions && (
        <View style={styles.warningCard}>
          <Text style={styles.warningText}>
            ⚠️ Storage permissions required to monitor WhatsApp media
            {Platform.Version >= 30 && '\n\nFor Android 11+: Grant "All files access" in Settings'}
          </Text>
          <TouchableOpacity style={styles.grantBtn} onPress={requestPermissions}>
            <Text style={styles.grantBtnText}>
              {Platform.Version >= 30 ? 'Open Settings' : 'Grant Permissions'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Media List */}
      <View style={styles.mediaSection}>
        <Text style={styles.sectionTitle}>Saved Media</Text>
        
        {savedMedia.length > 0 ? (
          <FlatList
            data={savedMedia}
            renderItem={renderMediaItem}
            keyExtractor={(item) => item.id}
            numColumns={viewMode === 'grid' ? 2 : 1}
            key={viewMode} // Force re-render when view mode changes
            contentContainerStyle={styles.mediaList}
            showsVerticalScrollIndicator={false}
          />
        ) : (
          <View style={styles.emptyState}>
            <DownloadIcon size={64} color="#666" />
            <Text style={styles.emptyText}>No media saved yet</Text>
            <Text style={styles.emptySubtext}>
              {hasPermissions 
                ? 'Turn on monitoring to start saving WhatsApp media'
                : 'Grant permissions and turn on monitoring to start'
              }
            </Text>
          </View>
        )}
      </View>

      {/* Media Viewer Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <TouchableOpacity 
            style={styles.modalBackdrop}
            onPress={() => setModalVisible(false)}
          />
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{selectedMedia?.name}</Text>
            
            <View style={styles.modalMediaContainer}>
              {selectedMedia?.type === 'video' ? (
                <View style={styles.modalVideoPlaceholder}>
                  <Image
                    source={{ uri: `file://${selectedMedia.path}` }}
                    style={styles.modalVideoPreview}
                    resizeMode="cover"
                    onError={() => console.log('Error loading modal video:', selectedMedia.path)}
                  />
                  <View style={styles.modalPlayOverlay}>
                    <PlayIcon size={48} color="#fff" />
                    <Text style={styles.modalVideoText}>Tap to play video</Text>
                  </View>
                </View>
              ) : (
                <Image
                  source={{ uri: `file://${selectedMedia?.path}` }}
                  style={styles.modalImagePreview}
                  resizeMode="contain"
                  onError={() => console.log('Error loading modal image:', selectedMedia?.path)}
                />
              )}
            </View>
            
            <View style={styles.modalInfo}>
              <Text style={styles.modalInfoText}>Size: {selectedMedia?.size}</Text>
              <Text style={styles.modalInfoText}>
                Expires in: {selectedMedia && formatTimeRemaining(selectedMedia.expiresAt)}
              </Text>
              <Text style={styles.modalInfoText}>Path: {selectedMedia?.path}</Text>
              <Text style={styles.modalInfoText}>
                Created: {selectedMedia?.createdAt.toLocaleString()}
              </Text>
            </View>
            
            <TouchableOpacity 
              style={styles.modalCloseBtn}
              onPress={() => setModalVisible(false)}
            >
              <Text style={styles.modalCloseBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 30,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 15,
  },
  refreshBtn: {
    padding: 8,
  },
  viewModeBtn: {
    padding: 8,
  },
  settingsBtn: {
    padding: 8,
  },
  statusCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    margin: 20,
    padding: 20,
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  statusInfo: {
    flex: 1,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  mediaCount: {
    fontSize: 14,
    color: '#999',
  },
  warningCard: {
    backgroundColor: '#2a1a00',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ff9800',
  },
  warningText: {
    color: '#ff9800',
    fontSize: 14,
    marginBottom: 10,
  },
  grantBtn: {
    backgroundColor: '#ff9800',
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  grantBtnText: {
    color: '#fff',
    fontWeight: '600',
  },
  mediaSection: {
    flex: 1,
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 15,
  },
  mediaList: {
    paddingBottom: 20,
  },
  gridItem: {
    flex: 1,
    margin: 5,
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    overflow: 'hidden',
  },
  expiredItem: {
    opacity: 0.6,
    borderWidth: 1,
    borderColor: '#ff4444',
  },
  mediaContainer: {
    height: 120,
    position: 'relative',
  },
  videoPlaceholder: {
    flex: 1,
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  videoThumbnail: {
    width: '100%',
    height: '100%',
  },
  playIconOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -16 }, { translateY: -16 }],
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 20,
    padding: 8,
  },
  imagePreview: {
    width: '100%',
    height: '100%',
    backgroundColor: '#2a2a2a',
  },
  imagePlaceholder: {
    flex: 1,
    backgroundColor: '#2a2a2a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mediaType: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  deleteBtn: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 4,
    borderRadius: 4,
  },
  mediaInfo: {
    padding: 12,
  },
  mediaName: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  mediaSize: {
    fontSize: 11,
    color: '#999',
    marginBottom: 4,
  },
  expiryInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expiryText: {
    fontSize: 10,
    color: '#666',
    marginLeft: 4,
  },
  expiringSoon: {
    color: '#ff4444',
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    marginVertical: 4,
    padding: 15,
    borderRadius: 12,
  },
  listMediaIcon: {
    marginRight: 15,
    width: 50,
    height: 50,
    borderRadius: 8,
    overflow: 'hidden',
  },
  listVideoContainer: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  listVideoThumbnail: {
    width: '100%',
    height: '100%',
  },
  listPlayIcon: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -8 }, { translateY: -8 }],
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    padding: 4,
  },
  listImageThumbnail: {
    width: '100%',
    height: '100%',
  },
  listMediaInfo: {
    flex: 1,
  },
  listMediaName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  listMediaDetails: {
    fontSize: 12,
    color: '#999',
  },
  listDeleteBtn: {
    padding: 8,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 20,
    padding: 20,
    width: width * 0.9,
    maxHeight: height * 0.8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 20,
    textAlign: 'center',
  },
  modalMediaContainer: {
    height: 200,
    marginBottom: 20,
    borderRadius: 12,
    overflow: 'hidden',
  },
  modalVideoPlaceholder: {
    flex: 1,
    backgroundColor: '#333',
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  modalVideoPreview: {
    width: '100%',
    height: '100%',
  },
  modalPlayOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -50 }, { translateY: -30 }],
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  modalImagePreview: {
    width: '100%',
    height: '100%',
    backgroundColor: '#2a2a2a',
  },
  modalImagePlaceholder: {
    flex: 1,
    backgroundColor: '#2a2a2a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalVideoText: {
    color: '#fff',
    marginTop: 8,
    fontSize: 16,
  },
  modalImageText: {
    color: '#666',
    marginTop: 8,
    fontSize: 16,
  },
  modalInfo: {
    marginBottom: 20,
  },
  modalInfoText: {
    fontSize: 14,
    color: '#999',
    marginBottom: 8,
  },
  modalCloseBtn: {
    backgroundColor: '#4CAF50',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalCloseBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default WhatsAppSaverApp;