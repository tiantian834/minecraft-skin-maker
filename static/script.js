const form = document.getElementById("skinForm");
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("skinFile");
const placeholder = document.getElementById("uploadPlaceholder");
const previewBox = document.getElementById("previewBox");
const previewImg = document.getElementById("previewImg");
const fileNameEl = document.getElementById("fileName");
const fileResEl = document.getElementById("fileResolution");
const changeFileBtn = document.getElementById("changeFileBtn");
const armModelSelect = document.getElementById("armModel");
const statusEl = document.getElementById("statusMessage");
const submitBtn = document.getElementById("submitBtn");

const viewer3dContainer = document.getElementById("viewer3dContainer");
const canvas3d = document.getElementById("skin3dCanvas");
const resetCameraBtn = document.getElementById("resetCameraBtn");

let isValidImage = false;
let scene, camera, renderer, characterGroup;
let isDragging3D = false;
let prevPointer = { x: 0, y: 0 };
let cameraDistance = 42;

function showStatus(message, type) {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
}

function clearStatus() {
  statusEl.className = "status hidden";
  statusEl.textContent = "";
}

function init3DViewer() {
  if (renderer) return;

  scene = new THREE.Scene();

  const width = canvas3d.clientWidth || 320;
  const height = canvas3d.clientHeight || 300;
  camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 200);
  camera.position.set(0, 4, cameraDistance);

  renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, alpha: true });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.35);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
  dirLight.position.set(12, 24, 18);
  scene.add(dirLight);

  characterGroup = new THREE.Group();
  characterGroup.position.y = -2;
  scene.add(characterGroup);

  canvas3d.addEventListener("pointerdown", (e) => {
    isDragging3D = true;
    prevPointer = { x: e.clientX, y: e.clientY };
  });

  window.addEventListener("pointerup", () => {
    isDragging3D = false;
  });

  window.addEventListener("pointermove", (e) => {
    if (!isDragging3D || !characterGroup) return;
    const dx = e.clientX - prevPointer.x;
    const dy = e.clientY - prevPointer.y;
    prevPointer = { x: e.clientX, y: e.clientY };

    characterGroup.rotation.y += dx * 0.012;
    characterGroup.rotation.x = Math.max(
      -Math.PI / 3,
      Math.min(Math.PI / 3, characterGroup.rotation.x + dy * 0.01)
    );
  });

  canvas3d.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      cameraDistance = Math.max(20, Math.min(75, cameraDistance + e.deltaY * 0.02));
      camera.position.z = cameraDistance;
    },
    { passive: false }
  );

  resetCameraBtn.addEventListener("click", () => {
    cameraDistance = 42;
    camera.position.set(0, 4, cameraDistance);
    if (characterGroup) characterGroup.rotation.set(0, 0, 0);
  });

  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
  }
  animate();
}

let activeTextures = [];

function clearActiveTextures() {
  activeTextures.forEach((tex) => tex.dispose());
  activeTextures = [];
}

function createFaceTexture(sourceCanvas, sx, sy, sw, sh, flipHorizontal = false, rotateDeg = 0) {
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = Math.max(1, Math.round(sw));
  faceCanvas.height = Math.max(1, Math.round(sh));
  const ctx = faceCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  ctx.save();
  ctx.translate(faceCanvas.width / 2, faceCanvas.height / 2);
  if (rotateDeg !== 0) {
    ctx.rotate((rotateDeg * Math.PI) / 180);
  }
  if (flipHorizontal) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    sourceCanvas,
    sx,
    sy,
    sw,
    sh,
    -faceCanvas.width / 2,
    -faceCanvas.height / 2,
    faceCanvas.width,
    faceCanvas.height
  );
  ctx.restore();

  const texture = new THREE.CanvasTexture(faceCanvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  activeTextures.push(texture);
  return texture;
}

function createCuboidPart(sourceCanvas, w, h, d, uvX, uvY, scale, isOverlay, pos) {
  const expand = isOverlay ? 0.5 : 0;
  const geometry = new THREE.BoxGeometry(w + expand, h + expand, d + expand);

  const x = uvX * scale;
  const y = uvY * scale;
  const fw = w * scale;
  const fh = h * scale;
  const fd = d * scale;

  // Urutan sisi BoxGeometry: [+X Right, -X Left, +Y Top, -Y Bottom, +Z Front, -Z Back]
  const faceDefs = [
    { sx: x, sy: y + fd, sw: fd, sh: fh },               // +X: Right
    { sx: x + fd + fw, sy: y + fd, sw: fd, sh: fh },       // -X: Left
    { sx: x + fd, sy: y, sw: fw, sh: fd },               // +Y: Top
    { sx: x + fd + fw, sy: y, sw: fw, sh: fd },           // -Y: Bottom
    { sx: x + fd, sy: y + fd, sw: fw, sh: fh },          // +Z: Front
    { sx: x + fd + fw + fd, sy: y + fd, sw: fw, sh: fh },  // -Z: Back
  ];

  const materials = faceDefs.map((f) => {
    const tex = createFaceTexture(sourceCanvas, f.sx, f.sy, f.sw, f.sh);
    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: isOverlay ? 0.25 : 0.9,
      roughness: 0.85,
      metalness: 0.05,
    });
  });

  const mesh = new THREE.Mesh(geometry, materials);
  mesh.position.set(pos.x, pos.y, pos.z);
  return mesh;
}

function renderSkin3D(imgElement, armModel) {
  if (!imgElement.complete || imgElement.naturalWidth === 0) return;

  init3DViewer();
  viewer3dContainer.classList.remove("hidden");

  while (characterGroup.children.length > 0) {
    const child = characterGroup.children[0];
    child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    } else if (child.material) {
      if (child.material.map) child.material.map.dispose();
      child.material.dispose();
    }
    characterGroup.remove(child);
  }
  clearActiveTextures();

  const texSize = imgElement.naturalWidth; // 64 atau 128
  const scale = texSize / 64;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = texSize;
  sourceCanvas.height = texSize;
  const sCtx = sourceCanvas.getContext("2d");
  sCtx.imageSmoothingEnabled = false;
  sCtx.drawImage(imgElement, 0, 0);

  const isSlim = armModel === "slim";
  const armW = isSlim ? 3 : 4;
  const armOffsetX = isSlim ? 5.5 : 6;

  const parts = [
    // Head
    { w: 8, h: 8, d: 8, bx: 0, by: 0, ox: 32, oy: 0, x: 0, y: 12, z: 0 },
    // Torso
    { w: 8, h: 12, d: 4, bx: 16, by: 16, ox: 16, oy: 32, x: 0, y: 2, z: 0 },
    // Right Arm
    { w: armW, h: 12, d: 4, bx: 40, by: 16, ox: 40, oy: 32, x: -armOffsetX, y: 2, z: 0 },
    // Left Arm
    { w: armW, h: 12, d: 4, bx: 32, by: 48, ox: 48, oy: 48, x: armOffsetX, y: 2, z: 0 },
    // Right Leg
    { w: 4, h: 12, d: 4, bx: 0, by: 16, ox: 0, oy: 32, x: -2, y: -10, z: 0 },
    // Left Leg
    { w: 4, h: 12, d: 4, bx: 16, by: 48, ox: 0, oy: 48, x: 2, y: -10, z: 0 },
  ];

  for (const p of parts) {
    const pos = { x: p.x, y: p.y, z: p.z };
    characterGroup.add(createCuboidPart(sourceCanvas, p.w, p.h, p.d, p.bx, p.by, scale, false, pos));
    characterGroup.add(createCuboidPart(sourceCanvas, p.w, p.h, p.d, p.ox, p.oy, scale, true, pos));
  }

  renderer.render(scene, camera);
}

function handleFileSelect(file) {
  clearStatus();
  isValidImage = false;

  if (!file) return;
  if (file.type !== "image/png") {
    showStatus("Hanya file berformat PNG yang diperbolehkan.", "error");
    fileInput.value = "";
    viewer3dContainer.classList.add("hidden");
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();

  img.onload = () => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const validSize = (w === 64 && h === 64) || (w === 128 && h === 128);

    previewImg.src = objectUrl;
    fileNameEl.textContent = file.name;
    fileResEl.textContent = `${w} × ${h} px`;

    placeholder.classList.add("hidden");
    previewBox.classList.remove("hidden");

    if (!validSize) {
      showStatus(
        `Dimensi gambar ${w}×${h} tidak didukung. Gunakan ukuran 64×64 atau 128×128 piksel.`,
        "error"
      );
      isValidImage = false;
      viewer3dContainer.classList.add("hidden");
    } else {
      isValidImage = true;
      renderSkin3D(img, armModelSelect.value);
    }
  };

  img.src = objectUrl;
}

armModelSelect.addEventListener("change", () => {
  if (isValidImage && previewImg.src) {
    renderSkin3D(previewImg, armModelSelect.value);
  }
});

dropZone.addEventListener("click", (e) => {
  if (e.target !== changeFileBtn) {
    fileInput.click();
  }
});

changeFileBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", (e) => {
  handleFileSelect(e.target.files[0]);
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    handleFileSelect(file);
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearStatus();

  if (!fileInput.files.length || !isValidImage) {
    showStatus("Pilih file PNG skin dengan ukuran 64×64 atau 128×128 terlebih dahulu.", "error");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Membuat .mcpack...";

  try {
    const formData = new FormData(form);
    const response = await fetch("/api/build-mcpack", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.detail || "Gagal memproses skin pack.");
    }

    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="([^"]+)"/);
    const downloadName = match ? match[1] : "custom_skin.mcpack";

    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(downloadUrl);

    showStatus(`Berhasil! File "${downloadName}" telah diunduh.`, "success");
  } catch (err) {
    showStatus(err.message, "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Buat & Unduh .mcpack";
  }
});