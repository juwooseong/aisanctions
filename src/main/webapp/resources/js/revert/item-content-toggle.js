/* ============================================================================
 * item-content-toggle.js
 * ----------------------------------------------------------------------------
 * 항목심사 그리드(#sanctionRstTable) "항목내용·수기입력·수기 추가 없는 행 접기/펼치기" — 분리 애드온.
 * revert/detail/detail.jsp 에서만 로드한다 (common_detail.js / manual-add-column.js 무수정).
 *
 * 동작:
 *   - 그리드가 그려질 때마다(draw.dt), 그리고 접기 버튼으로 접을 때 "항목내용"(원본 데이터 배열 [3])과
 *     "수기입력", "수기 추가" 컬럼(manual-add-column.js, 여러 개면 전부)이 모두 비어 있거나 공백뿐인
 *     행에 .row-empty-ctt 클래스를 붙인다.
 *     → 항목내용·수기입력·수기 추가 중 하나라도 값이 있는 행은 접어도 보인다.
 *     "수기 추가"도 행의 입력칸(.manual-col-input) 현재 값을 읽는다 (disabled 칸의 저장된 값 포함).
 *     수기입력은 사용자가 입력·수정한 값이 반영되도록 행의 입력칸(.itm-inpt-hndg-inp) 현재 값을 읽는다
 *     (원본 데이터 [4]는 조회 시점 값으로 만든 <input> HTML 이라 입력 내용이 반영되지 않음).
 *     입력칸이 없는 화면 상태(globalCallType != "A")에서는 [4]의 글자를 그대로 쓴다.
 *     입력 중에는 다시 판정하지 않는다 (접힌 상태에서 수기입력을 지워도 고치던 행이 바로 사라지지 않게,
 *     다음 접기/그리드 다시 그리기 때 반영).
 *   - 접기 버튼(#btnToggleEmptyCtt)은 그리드 영역(.tbCon-detail)에 .hide-empty-ctt 클래스만
 *     켜고 끈다. CSS 로 .row-empty-ctt 행을 display:none 처리한다.
 *   - 기본은 펼침(전체 표시). 접힘 상태는 화면이 열려 있는 동안 BL 탭 이동, 임시저장 후 재조회,
 *     "수기 추가" 컬럼 추가/삭제(그리드 재생성) 후에도 그대로 유지된다. 새로고침하면 펼침으로 돌아온다.
 *
 * 행을 DataTables 검색 필터로 빼지 않고 CSS 로 숨기는 이유:
 *   common_detail.js 의 키 이동/클릭 하이라이트가 화면상의 행 순번(tr.eq(), #index_N,
 *   globalSanctionRstListData[순번])으로 행을 찾는다. 행을 DOM 에 그대로 두면 이 순번 연결,
 *   No 번호, 저장 파라미터가 모두 그대로 유지된다.
 *
 * 키 이동 보정 (접힘 상태일 때만):
 *   원래 키 이동은 숨겨진 행의 입력칸으로 focus 를 옮기려다 실패해 이동이 멈춘다.
 *   그래서 접힘 상태에서는 "수기입력"(.itm-inpt-hndg-inp)과 "수기 추가"(.manual-col-input)
 *   입력칸의 엔터/↓/↑/Tab 을 이 파일이 먼저 받아 보이는 행 사이에서만 이동시키고, 이벤트가
 *   document 까지 올라가지 않게 막는다 (#t2 에 위임 바인딩 → document 핸들러보다 먼저 실행).
 *   펼침 상태에서는 아무것도 하지 않아 기존 동작과 완전히 같다.
 * ============================================================================ */
(function () {
	"use strict";

	var TABLE_ID = 'sanctionRstTable';
	var EMPTY_ROW_CLASS = 'row-empty-ctt';   // 항목내용 없는 행
	var COLLAPSED_CLASS = 'hide-empty-ctt';  // 그리드 영역: 접힘 상태
	var CTT_DATA_IDX = 3;                    // 원본 데이터 배열에서 "항목내용" 위치 (fn_setSanctionRst)
	var HNDG_DATA_IDX = 4;                   // 원본 데이터 배열에서 "수기입력" 위치 (입력칸 HTML 또는 글자)
	var HNDG_INPUT_SEL = 'input.itm-inpt-hndg-inp';  // 수기입력 입력칸
	var MANUAL_COL_INPUT_SEL = 'input.manual-col-input';  // 수기 추가 입력칸 (manual-add-column.js)

	var collapsed = false;   // 기본 펼침
	var emptyCount = 0;      // 현재 그리드(선택된 BL 그룹)의 항목내용·수기입력·수기 추가 모두 없는 행 수

	// 숨김 CSS 는 이 화면에서만 필요하므로 공용 CSS 파일 대신 여기서 넣는다.
	$('<style type="text/css">'
		+ '.' + COLLAPSED_CLASS + ' #' + TABLE_ID + ' tbody tr.' + EMPTY_ROW_CLASS + ' { display: none; }'
		+ '.tbWrap .tbTop .item-ctt-toggle-btn { float: right; margin: 4px 5px 4px 0; }'
		+ '</style>').appendTo('head');

	function $area() {
		return $('#t2 .tbCon-detail');
	}

	function isEmptyCtt(v) {
		return $.trim(v === undefined || v === null ? '' : String(v)) === '';
	}

	// 행의 수기입력 값 : 입력칸이 있으면 현재 입력값, 없으면 원본 데이터 [4]의 글자
	function hndgText(node, d) {
		var $inp = $(node).find(HNDG_INPUT_SEL);
		if ($inp.length > 0) {
			return $inp.val();
		}
		var raw = d ? d[HNDG_DATA_IDX] : '';
		if (raw === undefined || raw === null) { return ''; }
		raw = String(raw);
		return raw.indexOf('<') > -1 ? $('<div>').html(raw).text() : raw;
	}

	// 행의 수기 추가 입력칸 중 값이 있는 칸이 있는지
	function hasManualColValue(node) {
		var found = false;
		$(node).find(MANUAL_COL_INPUT_SEL).each(function () {
			if (!isEmptyCtt($(this).val())) {
				found = true;
				return false;
			}
		});
		return found;
	}

	function updateButton() {
		var $btn = $('#btnToggleEmptyCtt');
		if (collapsed) {
			$btn.text('▼ 전체 펼치기' + (emptyCount > 0 ? ' (' + emptyCount + '건 숨김)' : ''));
		} else {
			$btn.text('▲ 내용 없는 항목 접기');
		}
	}

	// 그리드가 새로 그려질 때마다(그리고 접을 때) 항목내용·수기입력·수기 추가 모두 없는 행 표시를 다시 붙인다.
	// (BL 탭 이동·재조회 시 fn_setSanctionRst 의 clear/rows.add → draw,
	//  "수기 추가" 컬럼 추가/삭제 시 manual-add-column.js 의 destroy 후 재생성 → draw)
	function markEmptyRows(api) {
		var cnt = 0;
		api.rows().every(function () {
			var d = this.data();
			var empty = isEmptyCtt(d ? d[CTT_DATA_IDX] : '')
				&& isEmptyCtt(hndgText(this.node(), d))
				&& !hasManualColValue(this.node());
			$(this.node()).toggleClass(EMPTY_ROW_CLASS, empty);
			if (empty) { cnt++; }
		});
		emptyCount = cnt;
		updateButton();
	}

	// DataTables 1.10 이벤트는 document 까지 버블링되므로 테이블이 재생성되어도 이 바인딩은 유지된다.
	$(document).on('draw.dt', function (e, settings) {
		if (!settings || !settings.nTable || settings.nTable.id !== TABLE_ID) { return; }
		markEmptyRows(new $.fn.dataTable.Api(settings));
	});

	function setCollapsed(on) {
		collapsed = on;
		// 접을 때 다시 판정 : 펼친 상태에서 새로 입력한 수기입력·수기 추가 반영
		if (on && $.fn.dataTable.isDataTable('#' + TABLE_ID)) {
			markEmptyRows($('#' + TABLE_ID).DataTable());
		}
		$area().toggleClass(COLLAPSED_CLASS, on);
		// 숨겨질 행의 입력칸에 포커스가 있으면 풀어준다 (onchange 로 입력값은 그대로 반영됨)
		if (on) {
			var $focus = $(document.activeElement);
			if ($focus.closest('tr.' + EMPTY_ROW_CLASS).length > 0) {
				$focus.blur();
			}
			$('#' + TABLE_ID).find('tr.' + EMPTY_ROW_CLASS).find('td').removeClass('selected-sanction');
		}
		updateButton();
	}

	$(document).on('click', '#btnToggleEmptyCtt', function (e) {
		e.preventDefault();
		setCollapsed(!collapsed);
	});

	// 원본과 같은 하이라이트: "항목" 칸(td:eq(2)) + "수기입력" 칸(td:eq(4)) 또는 "수기 추가" 자신의 칸
	function highlightRow($input, isManual) {
		var $tr = $input.closest('tr');
		$('#' + TABLE_ID).find('tr').find('td').removeClass('selected-sanction');
		$tr.find('td').eq(2).addClass('selected-sanction');
		if (isManual) {
			$input.closest('td').addClass('selected-sanction');
		} else {
			$tr.find('td').eq(4).addClass('selected-sanction');
		}
	}

	$(function () {
		updateButton();

		$('#t2').on('keydown', '.itm-inpt-hndg-inp, .manual-col-input', function (e) {
			if (!collapsed || window.globalCallType !== 'A') { return; }

			var k = e.keyCode;
			if (k !== 13 && k !== 40 && k !== 38 && k !== 9) { return; }

			var $this = $(this);
			var isManual = $this.hasClass('manual-col-input');
			// 같은 컬럼의 입력칸 중 보이는 행만 (수기 추가는 비활성 칸도 제외 — manual-add-column.js 와 동일)
			var $list = isManual
				? $('#' + TABLE_ID + ' .manual-col-input[data-colid="' + $this.data('colid') + '"]:not(:disabled)')
				: $('#' + TABLE_ID + ' .itm-inpt-hndg-inp');
			$list = $list.filter(function () {
				return !$(this).closest('tr').hasClass(EMPTY_ROW_CLASS);
			});

			var idx = $list.index(this);
			if (idx < 0) { return; }

			// 원본 핸들러(common_detail.js / manual-add-column.js)는 숨겨진 칸으로 이동하려다 멈추므로 실행하지 않는다.
			e.stopPropagation();
			if (k === 9) { e.preventDefault(); }   // Tab 은 원본처럼 브라우저 기본 이동을 막는다

			var step = (k === 38 || (k === 9 && e.shiftKey)) ? -1 : 1;
			var next = idx + step;
			if (next < 0 || next >= $list.length) { return; }

			var $target = $list.eq(next);
			highlightRow($target, isManual);
			$target.focus().select();
		});
	});
})();
