const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', Boolean(ignore)),
  startWindowDrag: () => ipcRenderer.send('window-drag-start'),
  moveWindowDrag: () => ipcRenderer.send('window-drag-move'),
  endWindowDrag: () => ipcRenderer.send('window-drag-end'),
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  closeWindow: () => ipcRenderer.invoke('window-close'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('window-toggle-pin'),
  getAlwaysOnTop: () => ipcRenderer.invoke('window-get-pin'),
  openFolderDialog: () => ipcRenderer.invoke('open-folder-dialog'),
  loadInitialLibrary: () => ipcRenderer.invoke('load-initial-library'),
  readId3Slice: (absPath, maxBytes) => ipcRenderer.invoke('read-id3-slice', absPath, maxBytes),
  loadRatings: () => ipcRenderer.invoke('load-ratings'),
  saveRatings: (ratingsMap) => ipcRenderer.invoke('save-ratings', ratingsMap),
  scanDroppedFiles: (fileList) => {
    const paths = [];
    for (const file of fileList) {
      try {
        const p = webUtils ? webUtils.getPathForFile(file) : file.path;
        if (p) paths.push(p);
      } catch {
        if (file && file.path) paths.push(file.path);
      }
    }
    return ipcRenderer.invoke('scan-dropped-paths', paths);
  },
});
