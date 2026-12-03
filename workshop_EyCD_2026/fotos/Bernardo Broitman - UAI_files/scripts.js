function CierraModal(){
	console.log('modal-test-01')
	const event = new Event('closeModal');
    window.dispatchEvent(event);
	
}

function searchPrimo(){
	document.getElementById("primoQuery").value = "any,contains," + document.getElementById("primoQueryTemp").value;
	document.forms["searchForm"].submit();
}

function HistoryBack(){
	window.history.back();
}