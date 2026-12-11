/* ============================================================================
 * img-rotate.js
 * ----------------------------------------------------------------------------
 * 심사상세 이미지 회전 — 하이라이트·항목 박스·형광펜·핀을 이미지와 함께 회전 + 회전 방향 유지.
 * revert/detail/detail.jsp 에서만 로드한다 (annotation-host.js 다음).
 * common_detail.js / genesis.js / annotation-host.js 는 수정하지 않고 전역 함수 몽키패치로 동작한다.
 *
 * 기존 회전의 문제:
 *   fn_rotate → fn_rotate_img 가 캔버스 안에서 이미지만 고정 보정값(+100,-100,-200)으로 돌려 그려
 *   항목 박스·하이라이트·형광펜·핀은 같이 돌지 못함 → 회전 중에는 하이라이트를 끄고 형광펜·핀을 막아 두었음.
 *
 * 이 파일의 방식:
 *   1) 캔버스 안의 그림은 회전하지 않고(rotateVal 은 항상 360 유지), 캔버스 요소 전체를 CSS transform 으로 회전.
 *      캔버스에 그려지는 이미지·박스·하이라이트·형광펜·핀이 한 번에 같이 돌아간다.
 *      rotateVal 이 360 이므로 기존의 '회전 중 하이라이트 끔 / 형광펜·핀 막음' 조건도 걸리지 않는다.
 *   2) CSS 회전은 화면 자리(레이아웃 크기)를 바꾸지 않으므로, 90/270도일 때 캔버스 margin 으로
 *      자리를 가로·세로 바꾼 크기로 맞춰 #canvas_area 스크롤이 회전된 모양과 맞게 한다.
 *      캔버스 크기가 바뀔 때(확대/축소, 이미지 변경, 원문보기 모드)마다 ResizeObserver 로 다시 맞춤.
 *   3) 마우스 좌표 : 형광펜·핀 처리(annotation-host.js)가 회전 전 캔버스 좌표를 받도록
 *      fn_mouse_down/move/up 에서 이벤트의 clientX/Y 를 회전 전 위치로 바꿔 넘긴다.
 *      저장되는 좌표는 지금처럼 원본 이미지 기준 → 결재자 화면 등 회전 기능이 없는 화면에서도 위치 정확.
 *      화면 드래그 이동(genesis.js getMousePos)은 실제 화면 좌표를 써야 하므로 원래 값을 따로 넘긴다.
 *   4) 핀 의견 글자 : 핀 아이콘은 이미지와 같이 돌고, 옆의 의견 글자 상자만 화면 기준으로 똑바로 보이게
 *      캔버스 context 의 strokeText/fillText 를 감싸 핀 아이콘(FontAwesome 압정 글자)을 그린 직후
 *      아이콘 중심 기준으로 반대 방향 회전을 건다 (annotation-host.js 의 g.save()/restore() 범위 안에서만 유효).
 *   5) 회전 방향 유지 : 이미지별(inptMstSrno_inptTaskId) 회전 각도를 브라우저 localStorage 에 저장,
 *      이미지를 다시 띄울 때(fn_init_draw_image) 적용. 최근 300건만 보관.
 *      이미지 초기화 버튼(#zoomRefreshBtn)을 누르면 원위치로 돌리고 저장값도 지운다.
 * ============================================================================ */
(function ($) {
	"use strict";

	var STORAGE_KEY = 'aisanction.revertDetail.imgRotate';
	var MAX_KEEP = 300;
	var PIN_GLYPH = '';		// annotation-host.js 의 핀 아이콘(FontAwesome thumb-tack)

	var angle = 0;					// 현재 화면 회전 각도 (0/90/180/270, 시계 방향)
	var curKey = '';				// 현재 이미지 저장 키

	// ---------------------------------------------------------------- 저장
	function loadMap() {
		try {
			var m = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
			return (m && typeof m === 'object') ? m : {};
		} catch (e) {
			return {};
		}
	}

	function saveAngle(key, value) {
		if (!key) { return; }
		try {
			var m = loadMap();
			delete m[key];				// 다시 넣어 최근 순서로
			if (value) { m[key] = value; }
			var keys = Object.keys(m);
			while (keys.length > MAX_KEEP) { delete m[keys.shift()]; }
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(m));
		} catch (e) { /* 저장 불가 시 화면 안에서만 유지 */ }
	}

	function imageKey(taskId) {
		var mst = (typeof globalInptMstSrno !== 'undefined' && globalInptMstSrno) ? globalInptMstSrno : '';
		var id = (taskId != null && taskId !== '') ? taskId : $('#active_inptTaskId').val();
		return mst + '_' + (id || '0');
	}

	// ---------------------------------------------------------------- 화면 회전
	function canvasEl() {
		return document.getElementById('canvas');
	}

	// 회전된 모양에 맞게 캔버스 자리(margin) 조정
	function applyLayout() {
		var c = canvasEl();
		if (!c) { return; }
		if (!angle) {
			c.style.transform = '';
			c.style.margin = '';
			return;
		}
		c.style.transform = 'rotate(' + angle + 'deg)';
		if (angle % 180) {
			var w = c.offsetWidth, h = c.offsetHeight;
			// 레이아웃 자리를 가로 h · 세로 w 로 (중심 기준 회전이므로 위아래/좌우 반씩)
			c.style.margin = ((w - h) / 2) + 'px ' + ((h - w) / 2) + 'px';
		} else {
			c.style.margin = '';
		}
	}

	function setAngle(value, save) {
		angle = ((value % 360) + 360) % 360;
		applyLayout();
		if (save) { saveAngle(curKey, angle); }
	}

	// ---------------------------------------------------------------- 마우스 좌표
	// 화면 좌표(실제 clientX/Y) → 회전 전 캔버스 기준의 가상 clientX/Y
	// annotation-host.js mousePos 는 (clientX - rect.left) * c.width / rect.width 로 계산하므로
	// 그 식이 회전 전 캔버스 좌표가 되도록 값을 만든다.
	function remapEvent(e) {
		var c = canvasEl();
		if (!angle || !c || !e || e.__imgRotateReal) { return; }
		var r = c.getBoundingClientRect();
		if (!r.width || !r.height) { return; }
		var rx = e.clientX, ry = e.clientY;
		var rad = angle * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
		var dx = rx - (r.left + r.width / 2), dy = ry - (r.top + r.height / 2);
		// 회전 전 기준 화면 크기 (90/270 은 가로·세로가 바뀌어 있음)
		var w0 = (angle % 180) ? r.height : r.width;
		var h0 = (angle % 180) ? r.width : r.height;
		var lx = dx * cos + dy * sin + w0 / 2;
		var ly = -dx * sin + dy * cos + h0 / 2;
		try {
			Object.defineProperty(e, '__imgRotateReal', { value: { x: rx, y: ry }, configurable: true });
			Object.defineProperty(e, 'clientX', { value: r.left + lx * r.width / w0, configurable: true });
			Object.defineProperty(e, 'clientY', { value: r.top + ly * r.height / h0, configurable: true });
		} catch (err) { /* 바꿀 수 없으면 원래 좌표 그대로 */ }
	}

	// genesis.js 화면 드래그 이동은 실제 화면 좌표 기준
	function patchGetMousePos() {
		if (typeof window.getMousePos !== 'function') { return; }
		var orig = window.getMousePos;
		window.getMousePos = function (cv, evt) {
			// genesis.js 는 전역 canvas 를 넘기는데, fn_init 전에는 비어 있으므로 캔버스 요소로 대신
			cv = cv || canvasEl();
			if (!cv) { return { x: 0, y: 0 }; }
			if (evt && evt.__imgRotateReal) {
				var rect = cv.getBoundingClientRect();
				return { x: evt.__imgRotateReal.x - rect.left, y: evt.__imgRotateReal.y - rect.top };
			}
			return orig.call(this, cv, evt);
		};
	}

	function wrapMouse(name, type) {
		var prev = window[name];
		if (typeof prev !== 'function') { return; }
		var next = function (e) {
			remapEvent(e);
			return prev.apply(this, arguments);
		};
		window[name] = next;
		// fn_init 이 이미 예전 함수로 등록했으면 새 함수로 교체
		// (이후 fn_init 이 다시 등록해도 같은 함수라 중복 등록되지 않음)
		// fn_init 전(전역 canvas 미설정)에는 등록하지 않음 → 조회 전 마우스 이동 시 오류 방지, 등록은 fn_init 이 함
		var c = canvasEl();
		if (c && window.canvas) {
			c.removeEventListener(type, prev);
			c.addEventListener(type, next);
		}
	}

	// ---------------------------------------------------------------- 핀 의견 글자 똑바로
	function patchContext() {
		var c = canvasEl();
		var g = c && c.getContext ? c.getContext('2d') : null;
		if (!g || g.__imgRotatePatched) { return; }
		g.__imgRotatePatched = true;
		var origFill = g.fillText;
		g.fillText = function (text, x, y) {
			var res = origFill.apply(this, arguments);
			if (angle && text === PIN_GLYPH) {
				// 아이콘 중심(annotation-host.js drawThumbtack 의 midY 와 같은 계산) 기준 반대 회전
				// → 뒤이어 그리는 의견 글자 상자만 화면 기준으로 똑바로 (핀별 g.restore() 에서 해제)
				var m = this.measureText(PIN_GLYPH);
				var top = (m.actualBoundingBoxAscent != null) ? m.actualBoundingBoxAscent : 14;
				var hh = top + ((m.actualBoundingBoxDescent != null) ? m.actualBoundingBoxDescent : 0);
				var cx = Math.round(x), cy = Math.round(y) - top + hh / 2;
				this.translate(cx, cy);
				this.rotate(-angle * Math.PI / 180);
				this.translate(-cx, -cy);
			}
			return res;
		};
	}

	// ---------------------------------------------------------------- 연결
	function init() {
		var c = canvasEl();
		if (!c) { return; }

		// 회전 버튼 : 캔버스 그림은 그대로 두고 화면만 회전 (rotateVal 은 360 유지)
		window.fn_rotate = function (val) {
			if (typeof rotateVal !== 'undefined') { rotateVal = 360; }
			setAngle(angle + (val === 'r' ? 90 : -90), true);
		};

		// 이미지를 새로 띄울 때 저장된 각도 적용
		if (typeof window.fn_init_draw_image === 'function') {
			var origDraw = window.fn_init_draw_image;
			window.fn_init_draw_image = function (_inptBlGrpNo, _imexHisCd, _inptTaskId) {
				var res = origDraw.apply(this, arguments);
				curKey = imageKey(_inptTaskId);
				setAngle(loadMap()[curKey] || 0, false);
				return res;
			};
		}

		// 이미지 초기화 버튼 : 원위치 + 저장값 삭제
		$(document).on('click', '#zoomRefreshBtn', function () {
			setAngle(0, true);
		});

		// 확대/축소·이미지 변경·원문보기 모드로 캔버스 크기가 바뀌면 자리 다시 맞춤
		if (window.ResizeObserver) {
			new ResizeObserver(function () { if (angle % 180) { applyLayout(); } }).observe(c);
		}

		wrapMouse('fn_mouse_down', 'mousedown');
		wrapMouse('fn_mouse_move', 'mousemove');
		wrapMouse('fn_mouse_up', 'mouseup');
		patchGetMousePos();
		patchContext();
	}

	// annotation-host.js 의 초기화(fn_mouse_* 감싸기) 다음에 감싸야 하므로 DOM ready 에서 실행
	// (이 파일이 annotation-host.js 뒤에 로드되므로 ready 순서도 그 다음)
	$(init);
})(window.jQuery);
