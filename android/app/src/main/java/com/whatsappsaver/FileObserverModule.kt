// File: WhatsAppSaver/android/app/src/main/java/com/whatsappsaver/FileObserverModule.kt

package com.whatsappsaver

import android.os.Environment
import android.os.FileObserver
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.WritableMap
import com.facebook.react.bridge.Arguments
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

class FileObserverModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private var imageObserver: FileObserver? = null
    private var videoObserver: FileObserver? = null
    private val whatsAppImagesPath = "/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images"
    private val whatsAppVideosPath = "/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Video"
    private val fallbackImagesPath = "/WhatsApp/Media/WhatsApp Images"
    private val fallbackVideosPath = "/WhatsApp/Media/WhatsApp Video"
    private val appSaveDirectory = "/WhatsAppSaver"

    override fun getName(): String {
        return "FileObserverModule"
    }

    @ReactMethod
    fun checkPermissions(promise: Promise) {
        try {
            val hasPermission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Environment.isExternalStorageManager()
            } else {
                // For older versions, check if we can write to external storage
                val testFile = File(Environment.getExternalStorageDirectory(), "test_permission")
                try {
                    testFile.createNewFile()
                    testFile.delete()
                    true
                } catch (e: Exception) {
                    false
                }
            }
            promise.resolve(hasPermission)
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to check permissions: ${e.message}")
        }
    }

    @ReactMethod
    fun startWatching(promise: Promise) {
        try {
            val externalStorage = Environment.getExternalStorageDirectory()
            
            // Try new Android 11+ path first, then fallback to old path
            val imagePaths = listOf(
                "${externalStorage.absolutePath}$whatsAppImagesPath",
                "${externalStorage.absolutePath}$fallbackImagesPath"
            )
            
            val videoPaths = listOf(
                "${externalStorage.absolutePath}$whatsAppVideosPath",
                "${externalStorage.absolutePath}$fallbackVideosPath"
            )
            
            // Create app save directory if it doesn't exist
            createAppSaveDirectory()
            
            var imagePathFound = false
            var videoPathFound = false
            
            // Try to find and watch image directory
            for (path in imagePaths) {
                val dir = File(path)
                if (dir.exists() && dir.isDirectory) {
                    startWatchingImagesDirectory(path)
                    imagePathFound = true
                    android.util.Log.d("FileObserver", "Watching images at: $path")
                    break
                }
            }
            
            // Try to find and watch video directory
            for (path in videoPaths) {
                val dir = File(path)
                if (dir.exists() && dir.isDirectory) {
                    startWatchingVideosDirectory(path)
                    videoPathFound = true
                    android.util.Log.d("FileObserver", "Watching videos at: $path")
                    break
                }
            }
            
            if (!imagePathFound && !videoPathFound) {
                promise.reject("ERROR", "WhatsApp media directories not found. Make sure WhatsApp is installed and has media files.")
                return
            }
            
            val watchingMessage = mutableListOf<String>()
            if (imagePathFound) watchingMessage.add("images")
            if (videoPathFound) watchingMessage.add("videos")
            
            promise.resolve("Started watching ${watchingMessage.joinToString(" and ")}")
            
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to start watching: ${e.message}")
        }
    }

    @ReactMethod
    fun stopWatching(promise: Promise) {
        try {
            imageObserver?.stopWatching()
            videoObserver?.stopWatching()
            imageObserver = null
            videoObserver = null
            promise.resolve("File watching stopped successfully")
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to stop watching: ${e.message}")
        }
    }

    @ReactMethod
    fun copyFile(sourcePath: String, promise: Promise) {
        try {
            val sourceFile = File(sourcePath)
            if (!sourceFile.exists()) {
                promise.reject("ERROR", "Source file does not exist: $sourcePath")
                return
            }

            val fileName = sourceFile.name
            val destinationPath = "${Environment.getExternalStorageDirectory().absolutePath}$appSaveDirectory/$fileName"
            val destinationFile = File(destinationPath)

            // Create parent directories if they don't exist
            destinationFile.parentFile?.mkdirs()

            // Copy the file
            copyFileInternal(sourceFile, destinationFile)
            
            promise.resolve(destinationPath)
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to copy file: ${e.message}")
        }
    }

    @ReactMethod
    fun getFileSize(filePath: String, promise: Promise) {
        try {
            val file = File(filePath)
            if (file.exists()) {
                promise.resolve(file.length().toDouble())
            } else {
                promise.reject("ERROR", "File does not exist: $filePath")
            }
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to get file size: ${e.message}")
        }
    }

    @ReactMethod
    fun deleteFile(filePath: String, promise: Promise) {
        try {
            val file = File(filePath)
            if (file.exists()) {
                val deleted = file.delete()
                if (deleted) {
                    promise.resolve("File deleted successfully")
                } else {
                    promise.reject("ERROR", "Failed to delete file")
                }
            } else {
                promise.resolve("File does not exist")
            }
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to delete file: ${e.message}")
        }
    }

    @ReactMethod
    fun checkDirectoryExists(directoryPath: String, promise: Promise) {
        try {
            val directory = File(directoryPath)
            promise.resolve(directory.exists() && directory.isDirectory)
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to check directory: ${e.message}")
        }
    }

    @ReactMethod
    fun getSavedFiles(promise: Promise) {
        try {
            val externalStorage = Environment.getExternalStorageDirectory()
            val appDirectory = File("${externalStorage.absolutePath}$appSaveDirectory")
            
            if (!appDirectory.exists()) {
                promise.resolve(Arguments.createArray())
                return
            }
            
            val files = appDirectory.listFiles()?.filter { 
                it.isFile && isMediaFile(it.name) 
            } ?: emptyList()
            
            val fileArray = Arguments.createArray()
            
            for (file in files) {
                val fileInfo = Arguments.createMap().apply {
                    putString("name", file.name)
                    putString("path", file.absolutePath)
                    putDouble("size", file.length().toDouble())
                    putDouble("lastModified", file.lastModified().toDouble())
                    putString("type", if (isVideoFile(file.name)) "video" else "image")
                }
                fileArray.pushMap(fileInfo)
            }
            
            promise.resolve(fileArray)
        } catch (e: Exception) {
            promise.reject("ERROR", "Failed to get saved files: ${e.message}")
        }
    }

    private fun startWatchingImagesDirectory(path: String) {
        val directory = File(path)
        if (!directory.exists()) {
            return
        }

        imageObserver = object : FileObserver(path, CREATE or MOVED_TO) {
            override fun onEvent(event: Int, pathSegment: String?) {
                pathSegment?.let { fileName ->
                    val fullPath = "$path/$fileName"
                    val file = File(fullPath)
                    
                    android.util.Log.d("FileObserver", "Image event: $event, file: $fileName")
                    
                    // Check if it's an image file
                    if (isImageFile(fileName) && file.exists() && file.isFile) {
                        // Wait a bit to ensure file is fully written
                        Thread.sleep(500)
                        copyFileToAppDirectory(fullPath, fileName, "image")
                    }
                }
            }
        }

        imageObserver?.startWatching()
    }

    private fun startWatchingVideosDirectory(path: String) {
        val directory = File(path)
        if (!directory.exists()) {
            return
        }

        videoObserver = object : FileObserver(path, CREATE or MOVED_TO) {
            override fun onEvent(event: Int, pathSegment: String?) {
                pathSegment?.let { fileName ->
                    val fullPath = "$path/$fileName"
                    val file = File(fullPath)
                    
                    android.util.Log.d("FileObserver", "Video event: $event, file: $fileName")
                    
                    // Check if it's a video file
                    if (isVideoFile(fileName) && file.exists() && file.isFile) {
                        // Wait a bit to ensure file is fully written
                        Thread.sleep(500)
                        copyFileToAppDirectory(fullPath, fileName, "video")
                    }
                }
            }
        }

        videoObserver?.startWatching()
    }

    private fun createAppSaveDirectory() {
        val externalStorage = Environment.getExternalStorageDirectory()
        val appDirectory = File("${externalStorage.absolutePath}$appSaveDirectory")
        
        if (!appDirectory.exists()) {
            val created = appDirectory.mkdirs()
            android.util.Log.d("FileObserver", "App directory created: $created at ${appDirectory.absolutePath}")
        }
    }

    private fun isMediaFile(fileName: String): Boolean {
        return isImageFile(fileName) || isVideoFile(fileName)
    }

    private fun isImageFile(fileName: String): Boolean {
        val lowercaseFileName = fileName.lowercase()
        val imageExtensions = listOf(".jpg", ".jpeg", ".png", ".webp", ".gif")
        return imageExtensions.any { lowercaseFileName.endsWith(it) }
    }

    private fun isVideoFile(fileName: String): Boolean {
        val lowercaseFileName = fileName.lowercase()
        val videoExtensions = listOf(".mp4", ".avi", ".mov", ".3gp", ".mkv")
        return videoExtensions.any { lowercaseFileName.endsWith(it) }
    }

    private fun copyFileToAppDirectory(sourcePath: String, fileName: String, type: String) {
        try {
            val sourceFile = File(sourcePath)
            
            // Don't copy if source doesn't exist or is empty
            if (!sourceFile.exists() || sourceFile.length() == 0L) {
                android.util.Log.w("FileObserver", "Source file doesn't exist or is empty: $sourcePath")
                return
            }
            
            val destinationPath = "${Environment.getExternalStorageDirectory().absolutePath}$appSaveDirectory/$fileName"
            val destinationFile = File(destinationPath)

            // Don't copy if destination already exists
            if (destinationFile.exists()) {
                android.util.Log.d("FileObserver", "File already exists: $destinationPath")
                return
            }

            // Copy the file
            copyFileInternal(sourceFile, destinationFile)

            android.util.Log.d("FileObserver", "File copied successfully: $destinationPath")

            // Emit event to React Native
            val eventData = Arguments.createMap().apply {
                putString("path", destinationPath)
                putString("name", fileName)
                putString("type", type)
                putDouble("size", destinationFile.length().toDouble())
                putDouble("timestamp", System.currentTimeMillis().toDouble())
            }

            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onFileCreated", eventData)
                
        } catch (e: Exception) {
            android.util.Log.e("FileObserver", "Error copying file: ${e.message}", e)
        }
    }

    private fun copyFileInternal(sourceFile: File, destinationFile: File) {
        var inputStream: FileInputStream? = null
        var outputStream: FileOutputStream? = null
        
        try {
            inputStream = FileInputStream(sourceFile)
            outputStream = FileOutputStream(destinationFile)
            
            val buffer = ByteArray(1024)
            var length: Int
            
            while (inputStream.read(buffer).also { length = it } > 0) {
                outputStream.write(buffer, 0, length)
            }
            
            outputStream.flush()
        } catch (e: IOException) {
            // Clean up partial file on error
            if (destinationFile.exists()) {
                destinationFile.delete()
            }
            throw e
        } finally {
            inputStream?.close()
            outputStream?.close()
        }
    }
}