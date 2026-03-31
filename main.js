import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { loadModelFromBuffer } from './loaders.js';

let camera, scene, renderer, controls;
let currentModel = null;
let currentXrButton = null;
let controller1, controller2;
let uiPanel;

init();
animate();

function init() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    uiPanel = document.getElementById('ui-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222222);

    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 1.6, 3); 

    const light = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
    light.position.set(0, 1, 0);
    scene.add(light);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    dirLight.position.set(0, 5, 5);
    scene.add(dirLight);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.6, 0);
    
    // SolidWorks Mouse Controls (MMB = Rotate, Ctrl+MMB = Pan, Shift+MMB = Zoom)
    controls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: null
    };
    controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN
    };
    
    // Capture pointerdown BEFORE OrbitControls to switch the MMB function dynamically
    window.addEventListener('pointerdown', (e) => {
        if (e.button === 1) { // 1 is Middle Mouse Button
            if (e.ctrlKey) {
                controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
            } else if (e.shiftKey) {
                controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
            } else {
                controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE;
            }
        }
    }, true);
    
    controls.update();

    setupXRButton();
    setupControllers();
    setupUI();

    window.addEventListener('resize', onWindowResize);
    
    // Hide UI entirely when in XR to avoid blocking view and position model perfectly
    renderer.xr.addEventListener('sessionstart', () => {
        uiPanel.classList.add('hidden');
        if (currentModel) {
            // The camera position is NOT updated to the headset's tracking position until the first render loop.
            // Using absolute (0, 0, -1) prevents the model from inheriting the old desktop camera position
            // and being teleported behind you!
            currentModel.position.set(0, 0, -1);
            currentModel.quaternion.identity();
        }
    });
    renderer.xr.addEventListener('sessionend', () => uiPanel.classList.remove('hidden'));
}

function setupXRButton() {
    const container = document.getElementById('xr-button-container');
    const mode = document.getElementById('xr-mode').value;
    
    if (currentXrButton && currentXrButton.parentNode === container) {
        container.removeChild(currentXrButton);
    }
    
    if (mode === 'ar') {
        currentXrButton = ARButton.createButton(renderer);
        scene.background = null; 
    } else {
        currentXrButton = VRButton.createButton(renderer);
        scene.background = new THREE.Color(0x222222);
    }
    container.appendChild(currentXrButton);
}

document.getElementById('xr-mode').addEventListener('change', setupXRButton);

// XR Interactions
function setupControllers() {
    controller1 = renderer.xr.getController(0);
    controller1.addEventListener('selectstart', onSelectStart);
    controller1.addEventListener('selectend', onSelectEnd);
    scene.add(controller1);

    controller2 = renderer.xr.getController(1);
    controller2.addEventListener('selectstart', onSelectStart);
    controller2.addEventListener('selectend', onSelectEnd);
    scene.add(controller2);

    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    const line = new THREE.Line(geometry);
    line.scale.z = 5;

    controller1.add(line.clone());
    controller2.add(line.clone());
}

const tempMatrix = new THREE.Matrix4();
let grabbed = false;

function onSelectStart(event) {
    const controller = event.target;
    if (currentModel) {
        tempMatrix.copy(controller.matrixWorld).invert();
        currentModel.applyMatrix4(tempMatrix);
        controller.add(currentModel);
        grabbed = true;
    }
}

function onSelectEnd(event) {
    const controller = event.target;
    if (grabbed && currentModel) {
        tempMatrix.copy(controller.matrixWorld);
        currentModel.applyMatrix4(tempMatrix);
        scene.add(currentModel);
        grabbed = false;
    }
}

// UI and File Handling
function setupUI() {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');

    // Bulletproof Drag and Drop prevention to stop file from opening in separate tab
    window.addEventListener("dragover", function(e) {
        e.preventDefault();
        e.stopPropagation();
    }, false);
    
    window.addEventListener("drop", function(e) {
        e.preventDefault();
        e.stopPropagation();
    }, false);

    dropZone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dropZone.classList.add('hover');
    });

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('hover');
    });

    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dropZone.classList.remove('hover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('hover');
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    // Handle file input selection. Triggered via the HTML <label for="file-input">
    fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
            handleFile(e.target.files[0]);
        }
        // Reset the value so the exact same file can be selected twice
        e.target.value = '';
    });
}

function handleFile(file) {
    const loadingMessage = document.getElementById('loading');
    loadingMessage.classList.remove('hidden');

    const ext = file.name.split('.').pop().toLowerCase();
    const reader = new FileReader();

    reader.onload = async (e) => {
        try {
            const buffer = e.target.result;
            const model = await loadModelFromBuffer(buffer, ext);
            
            if (currentModel) scene.remove(currentModel);
            
            currentModel = model;
            
            // Normalize size and center
            const box = new THREE.Box3().setFromObject(currentModel);
            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            
            const maxDim = Math.max(size.x, size.y, size.z);
            currentModel.scale.setScalar(0.5 / maxDim);
            
            const newBox = new THREE.Box3().setFromObject(currentModel);
            const newCenter = newBox.getCenter(new THREE.Vector3());
            currentModel.position.sub(newCenter);
            
            const wrapper = new THREE.Object3D();
            wrapper.add(currentModel);
            wrapper.position.set(0, 1.0, -1.0); // Desktop view placement (1m forward, 1m up)
            
            currentModel = wrapper; 
            scene.add(currentModel);
            
            loadingMessage.classList.add('hidden');
        } catch (err) {
            console.error(err);
            alert("Error loading model: " + err.message);
            loadingMessage.classList.add('hidden');
        }
    };
    
    reader.onerror = () => {
        alert("Error reading file");
        loadingMessage.classList.add('hidden');
    }

    reader.readAsArrayBuffer(file);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    renderer.setAnimationLoop(render);
}

function render() {
    controls.update();
    renderer.render(scene, camera);
}
