import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';

let occt;
let occtPromise = null;

async function initOcct() {
  if (!occtPromise) {
    occtPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './libs/occt-import-js.js';
      script.onload = () => {
        occtimportjs({
          locateFile: (path) => './libs/' + path
        }).then((instance) => {
          occt = instance;
          resolve();
        });
      };
      script.onerror = () => reject(new Error("Failed to load occt-import-js.js. Did you run setup.ps1?"));
      document.head.appendChild(script);
    });
  }
  return occtPromise;
}

export async function loadModelFromBuffer(buffer, extension) {
  extension = extension.toLowerCase();
  
  if (extension === 'stl') {
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    const material = new THREE.MeshStandardMaterial({ 
        color: 0x999999, 
        roughness: 0.3,
        metalness: 0.5 
    });
    return new THREE.Mesh(geometry, material);
  } 
  else if (extension === '3mf') {
    const loader = new ThreeMFLoader();
    const object = loader.parse(buffer);
    object.rotation.set(-Math.PI / 2, 0, 0);
    return object;
  }
  else if (extension === 'step' || extension === 'stp') {
    await initOcct();
    const content = new Uint8Array(buffer);
    const result = occt.ReadStepFile(content, null);
    
    if (!result || !result.meshes) {
        throw new Error('Failed to parse STEP file geometry.');
    }

    const root = new THREE.Object3D();
    const material = new THREE.MeshStandardMaterial({ 
      color: 0xaa2222,
      roughness: 0.4,
      metalness: 0.6
    });

    result.meshes.forEach(meshData => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(meshData.attributes.position.array, 3));
      if (meshData.attributes.normal) {
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.attributes.normal.array, 3));
      }
      if (meshData.index) {
        geometry.setIndex(new THREE.Uint32BufferAttribute(meshData.index.array, 1));
      }
      root.add(new THREE.Mesh(geometry, material));
    });
    
    return root;
  }
  else {
    throw new Error('Unsupported format: ' + extension);
  }
}
