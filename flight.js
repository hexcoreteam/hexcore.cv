// Cloud scene extracted from https://feel.com.au/js/jquery.main.js.
// Asset routing, texture filtering, fallback handling, and scroll-descent hook adapted for this page.
(function () {
function initClouds() {
	var isTouchDevice = ('ontouchstart' in window) || window.DocumentTouch && document instanceof window.DocumentTouch;

	var descent = 0;
	var active = true;
	var rafId = 0;
	var textureReady = false;
	var renderer = null;
	var scene = null;
	var camera = null;
	var material = null;

	var mouseX = 0, mouseY = 0;
	var smoothMouseY = 0;
	var elapsedMs = 0;
	var lastTick = 0;

	var windowHalfX = window.innerWidth / 2;
	var windowHalfY = window.innerHeight / 2;

	// Base blue fog color (#4584b4) and dense interior cloud mist (#edf4fa)
	var BASE_R = 0x45 / 255, BASE_G = 0x84 / 255, BASE_B = 0xb4 / 255;
	var MIST_R = 0xed / 255, MIST_G = 0xf4 / 255, MIST_B = 0xfa / 255;

	function smoothstep(edge0, edge1, x) {
		var t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
		return t * t * (3 - 2 * t);
	}

	window.__CLOUDS_SCENE__ = {
		setDescent: function (value) {
			descent = Math.min(1, Math.max(0, value || 0));
		},
		setActive: function (nextActive) {
			var flag = Boolean(nextActive);
			if (active === flag) return;
			active = flag;
			if (!active) {
				if (rafId) {
					cancelAnimationFrame(rafId);
					rafId = 0;
				}
				lastTick = 0;
			} else if (textureReady && renderer && !renderer.context.isContextLost() && !rafId) {
				lastTick = 0;
				rafId = requestAnimationFrame(animate);
			}
		}
	};

	if (isTouchDevice || !window.THREE || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	var container;
	var mesh, geometry;

	try {
		init();
	} catch (error) {
		// Keep the reference site’s static cloud artwork when WebGL cannot start.
		console.warn("Clouds WebGL initialization failed", error);
	}

	function init() {

		container = document.getElementById('clouds');
		if (!container) return;
		renderer = new THREE.WebGLRenderer( { antialias: false } );

		// Bg gradient

		var canvas = document.createElement('canvas');
		canvas.width = 32;
		canvas.height = window.innerHeight;

		var context = canvas.getContext( '2d' );

		var gradient = context.createLinearGradient( 0, 0, 0, canvas.height );
		// gradient.addColorStop(0, "#1e4877");
		// gradient.addColorStop(0.5, "#4584b4");

		context.fillStyle = gradient;
		context.fillRect(0, 0, canvas.width, canvas.height);

		container.style.background = 'url(' + canvas.toDataURL('image/png') + ')';
		container.style.backgroundSize = '32px 100%';

		camera = new THREE.PerspectiveCamera( 50, window.innerWidth / window.innerHeight, 1, 3000 );
		camera.position.z = 6000;

		scene = new THREE.Scene();

		geometry = new THREE.Geometry();

		var texture = THREE.ImageUtils.loadTexture( './cloud.png', null, onTextureLoaded );
		texture.magFilter = THREE.LinearFilter; // Mipmaps are valid only for minification.
		texture.minFilter = THREE.LinearMipMapLinearFilter;

		var fog = new THREE.Fog( 0x4584b4, - 100, 3000 );

		material = new THREE.ShaderMaterial( {

			uniforms: {

				"map": { type: "t", value: texture },
				"fogColor" : { type: "c", value: fog.color },
				"fogNear" : { type: "f", value: fog.near },
				"fogFar" : { type: "f", value: fog.far },

			},
			vertexShader: document.getElementById( 'vs' ).textContent,
			fragmentShader: document.getElementById( 'fs' ).textContent,
			depthWrite: false,
			depthTest: false,
			transparent: true

		} );

		var plane = new THREE.Mesh( new THREE.PlaneGeometry( 64, 64 ) );

		for ( var i = 0; i < 8000; i++ ) {

			plane.position.x = Math.random() * 1000 - 500;
			//plane.position.y = - Math.random() * Math.random() * 200 - 15;
			plane.position.y = - (Math.floor(Math.random() * (90 - 15)) + 15);
			plane.position.z = i;
			plane.rotation.z = Math.random() * Math.PI;
			plane.scale.x = plane.scale.y = Math.floor(Math.random() * (1.4 - 1.0)) + 1.0;

			THREE.GeometryUtils.merge( geometry, plane );

		}

		mesh = new THREE.Mesh( geometry, material );
		scene.add( mesh );

		mesh = new THREE.Mesh( geometry, material );
		mesh.position.z = - 8000;
		scene.add( mesh );

		renderer.setSize( window.innerWidth, window.innerHeight );
		container.appendChild( renderer.domElement );
		renderer.domElement.addEventListener('webglcontextlost', function () {
			document.documentElement.classList.remove('cloud-flight');
		});

		document.addEventListener( 'mousemove', onDocumentMouseMove, false );
		window.addEventListener( 'resize', onWindowResize, false );

	}

	function onTextureLoaded() {
		textureReady = true;
		if (active && !rafId) {
			lastTick = 0;
			rafId = requestAnimationFrame(animate);
		}
	}

	function onDocumentMouseMove( event ) {

		mouseX = ( event.clientX - windowHalfX ) * 0.25;
		mouseY = Math.min(( event.clientY - windowHalfY ) * 0.15, -12);

	}

	function onWindowResize() {

		windowHalfX = window.innerWidth / 2;
		windowHalfY = window.innerHeight / 2;

		camera.aspect = window.innerWidth / window.innerHeight;
		camera.updateProjectionMatrix();

		renderer.setSize( window.innerWidth, window.innerHeight );

	}

	function animate(now) {

		rafId = 0;
		if (!active || !renderer || renderer.context.isContextLost()) return;

		if (lastTick) {
			var dt = Math.min(50, Math.max(0, now - lastTick));
			elapsedMs += dt;
		}
		lastTick = now;

		var position = ( elapsedMs * 0.03 ) % 8000;

		camera.position.x += ( mouseX - camera.position.x ) * 0.01;
		smoothMouseY += ( - mouseY - smoothMouseY ) * 0.01;

		// Descend viewpoint smoothly into the cloud layer (y: -15..-90) and thicken shader fog
		var descentEase = smoothstep( 0.0, 0.72, descent );
		var pitchEase = smoothstep( 0.0, 0.58, descent );
		var fogMix = smoothstep( 0.08, 0.56, descent );

		camera.position.y = smoothMouseY - descentEase * 112;
		camera.rotation.x = -pitchEase * 0.24;
		camera.position.z = - position + 8000;

		if (material && material.uniforms) {
			material.uniforms.fogNear.value = -100 - fogMix * 240;
			material.uniforms.fogFar.value = 3000 - fogMix * 2760;
			material.uniforms.fogColor.value.setRGB(
				BASE_R + (MIST_R - BASE_R) * fogMix,
				BASE_G + (MIST_G - BASE_G) * fogMix,
				BASE_B + (MIST_B - BASE_B) * fogMix
			);
		}

		try {
			renderer.render( scene, camera );
		} catch (error) {
			console.warn("Clouds WebGL rendering failed", error);
			return;
		}
		if (!document.documentElement.classList.contains('cloud-flight')) {
			document.documentElement.classList.add('cloud-flight');
		}
		rafId = requestAnimationFrame( animate );

	}
}

initClouds();
})();
