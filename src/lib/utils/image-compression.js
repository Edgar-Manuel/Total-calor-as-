// @ts-check
import imageCompression from 'browser-image-compression';

/**
 * Image Compression Utilities
 *
 * Comprime imágenes antes de almacenarlas o enviarlas
 * Optimizado para mantener calidad mientras reduce tamaño
 */

/**
 * Opciones de compresión por defecto
 */
const DEFAULT_OPTIONS = {
  maxSizeMB: 0.5, // Máximo 500KB
  maxWidthOrHeight: 800, // Máximo 800px
  useWebWorker: true,
  fileType: 'image/jpeg',
  initialQuality: 0.8
};

/**
 * Comprimir imagen desde File/Blob
 * @param {File|Blob} imageFile
 * @param {Object} options
 * @returns {Promise<Blob>}
 */
export async function compressImage(imageFile, options = {}) {
  try {
    const compressOptions = {
      ...DEFAULT_OPTIONS,
      ...options
    };

    console.log('[ImageCompression] Original size:', (imageFile.size / 1024).toFixed(2), 'KB');

    const compressedBlob = await imageCompression(imageFile, compressOptions);

    console.log('[ImageCompression] Compressed size:', (compressedBlob.size / 1024).toFixed(2), 'KB');

    return compressedBlob;
  } catch (error) {
    console.error('[ImageCompression] Compression failed:', error);
    throw error;
  }
}

/**
 * Comprimir imagen desde DataURL
 * @param {string} dataUrl
 * @param {Object} options
 * @returns {Promise<Blob>}
 */
export async function compressFromDataURL(dataUrl, options = {}) {
  try {
    const blob = dataURLtoBlob(dataUrl);
    return await compressImage(blob, options);
  } catch (error) {
    console.error('[ImageCompression] DataURL compression failed:', error);
    throw error;
  }
}

/**
 * Convertir DataURL a Blob
 * @param {string} dataUrl
 * @returns {Blob}
 */
function dataURLtoBlob(dataUrl) {
  const arr = dataUrl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);

  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }

  return new Blob([u8arr], { type: mime });
}

/**
 * Convertir Blob a DataURL
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Redimensionar imagen manteniendo aspecto
 * @param {File|Blob} imageFile
 * @param {number} maxWidth
 * @param {number} maxHeight
 * @returns {Promise<Blob>}
 */
export async function resizeImage(imageFile, maxWidth = 800, maxHeight = 600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();

      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Calcular nuevas dimensiones manteniendo aspecto
        if (width > height) {
          if (width > maxWidth) {
            height = height * (maxWidth / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = width * (maxHeight / height);
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Canvas to Blob conversion failed'));
            }
          },
          'image/jpeg',
          0.8
        );
      };

      img.onerror = reject;
      img.src = e.target.result;
    };

    reader.onerror = reject;
    reader.readAsDataURL(imageFile);
  });
}

/**
 * Capturar foto desde stream de cámara
 * @param {MediaStream} stream
 * @param {HTMLVideoElement} videoElement
 * @returns {Promise<Blob>}
 */
export async function capturePhotoFromStream(stream, videoElement) {
  return new Promise((resolve, reject) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoElement.videoWidth;
      canvas.height = videoElement.videoHeight;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoElement, 0, 0);

      canvas.toBlob(
        async (blob) => {
          if (blob) {
            // Comprimir automáticamente
            const compressed = await compressImage(blob);
            resolve(compressed);
          } else {
            reject(new Error('Failed to capture photo'));
          }
        },
        'image/jpeg',
        0.9
      );
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Obtener dimensiones de una imagen
 * @param {File|Blob} imageFile
 * @returns {Promise<{width: number, height: number}>}
 */
export function getImageDimensions(imageFile) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();

      img.onload = () => {
        resolve({
          width: img.width,
          height: img.height
        });
      };

      img.onerror = reject;
      img.src = e.target.result;
    };

    reader.onerror = reject;
    reader.readAsDataURL(imageFile);
  });
}

/**
 * Validar que un archivo es una imagen
 * @param {File} file
 * @returns {boolean}
 */
export function isValidImageFile(file) {
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  return validTypes.includes(file.type);
}

/**
 * Crear thumbnail de imagen
 * @param {File|Blob} imageFile
 * @param {number} size
 * @returns {Promise<Blob>}
 */
export async function createThumbnail(imageFile, size = 150) {
  try {
    const compressedBlob = await imageCompression(imageFile, {
      maxSizeMB: 0.05, // 50KB máximo para thumbnail
      maxWidthOrHeight: size,
      useWebWorker: true,
      fileType: 'image/jpeg',
      initialQuality: 0.7
    });

    return compressedBlob;
  } catch (error) {
    console.error('[ImageCompression] Thumbnail creation failed:', error);
    throw error;
  }
}
