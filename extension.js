const vscode = require('vscode');

let rangeDictionary // dict: (filename: range array)
let documentItem
let workspaceItem

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
	// Get storage
	loadRanges(context);

	let disposable = vscode.commands.registerTextEditorCommand("vibetracker.toggle-ai-written", (editor, edit) => {
		let enable = true;
		let range = new vscode.Range(editor.selection.start, editor.selection.end);
		let key = getKey();

		// Check if ranges are intersecting
		let range1;
		let range2;

		rangeDictionary[key].forEach(element => {
			if (!element.contains(range)) return;

			// Delete if equal
			if (element.isEqual(range)) {
				let index = rangeDictionary[key].indexOf(element);
				rangeDictionary[key].splice(index, 1);

				enable = false;
				return;
			}
			
			// Intersect ranges
			let index = rangeDictionary[key].indexOf(element);
			rangeDictionary[key].splice(index, 1);

			let intersection = element.intersection(range);
			range1 = new vscode.Range(element.start, intersection.start);
			range2 = new vscode.Range(intersection.end, element.end);

			addRange(key, range1);
			addRange(key, range2);
			updateDecorations(editor);

			enable = false;
		});
	
		// Else, create new range
		if (enable)
			addRange(key, range);
			
		updateDecorations(editor);
		updateStorage(context);
	});

	context.subscriptions.push(disposable);

	// Status bar item
	documentItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right);
	documentItem.show()
	context.subscriptions.push(documentItem)

	workspaceItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right);
	workspaceItem.show()
	context.subscriptions.push(workspaceItem)

	// Reload decorations automatically
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(editor => {
			if (!editor) return;
			updateDecorations(editor);
		})
	);

	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(event => {
			let activeEditor = vscode.window.activeTextEditor;
			if (!activeEditor || event.document != activeEditor.document) return;

			let key = getKey();
			let ranges = event.contentChanges;

			rangeDictionary[key].forEach(range => {
				var rangeIndex = rangeDictionary[key].indexOf(range);
				var newRange = new vscode.Range(range.start, range.end);
				var contained = false;

				//var e = ranges[0]
				ranges.forEach(e => {
					if (e.range.contains(range))
						contained = true;

					if (contained) return

					var previousText = vscode.window.activeTextEditor.document.getText(e.range);
					var previousLength = previousText.length;
					var previousLines = (previousText.match(/\n/g) || []).length;
					var previousCharacters = previousLength - previousLines - (previousText.match(/\r/g) || []).length;

					var newText = e.text;
					var newLength = newText.length;
					var newLines = (newText.match(/\n/g) || []).length;
					var newCharacters = newLength - newLines - (newText.match(/\r\n/g) || []).length;

					var length = newLength - previousLength;
					var lines = newLines - previousLines;
					var characters = newCharacters - previousCharacters;

					console.log(lines)
					console.log(characters)
					console.log("--------")

					if (e.range.start.line != range.start.line && e.range.start.line != range.end.line) 
						characters = 0;

					if (range.start.isAfterOrEqual(e.range.end))
						newRange = new vscode.Range(newRange.start.translate(lines, characters), newRange.end);
					
					if (range.end.isAfterOrEqual(e.range.end))
						newRange = new vscode.Range(newRange.start, newRange.end.translate(lines, characters));
				})

				rangeDictionary[key].splice(rangeIndex, 1);
				if (!contained) addRange(key, newRange)
			});
			
			updateDecorations(activeEditor)
			updateStorage(context)
		})
	);

	if (vscode.window.activeTextEditor) {
		updateDecorations(vscode.window.activeTextEditor, context);
	}
}

function getKey() {
	let key = vscode.window.activeTextEditor.document.fileName;
	if (!(key in rangeDictionary)) rangeDictionary[key] = [];

	return key;
}

function addRange(key, range) {
	let unionArray = []

	rangeDictionary[key].forEach(element => {
		if (element.intersection(range) === undefined) return;
		unionArray.push(element);
	});

	let finalRange = range;

	unionArray.forEach(e => {
		finalRange = finalRange.union(e);
		let index = rangeDictionary[key].indexOf(e);
		rangeDictionary[key].splice(index, 1);
	});

	rangeDictionary[key].push(finalRange);
}

function loadRanges(context) {
	let object = context.workspaceState.get("rangeDictionary")
	if (object === undefined) object = {}

	Object.keys(object).forEach((key, index) => {
		object[key] = object[key].map(e => {
			return new vscode.Range(
				new vscode.Position(e[0].line, e[0].character),
				new vscode.Position(e[1].line, e[1].character)
			)
		})
	});

	rangeDictionary = object
}


function getDocumentAIPercentage() {
	let key = getKey();
	let document = vscode.window.activeTextEditor.document;
	let ranges = rangeDictionary[key];

	let aiLength = 0;
	ranges.forEach(e => aiLength += document.getText(e).length);

	let percentage = aiLength / document.getText().length;
	return percentage
}

const decorationType = vscode.window.createTextEditorDecorationType({
	dark: {
		backgroundColor: "#ffffff60"
	},
	light: {
		backgroundColor: "#00000060"
	}
});

function updateDecorations(editor) {
	let key = getKey();
	editor.setDecorations(decorationType, rangeDictionary[key]);

	// Update status bar items
	let percentage = Math.floor(getDocumentAIPercentage() * 100) + "%";
	documentItem.text = "$(notebook-edit) Document: " + percentage + " AI";
	workspaceItem.text = "$(symbol-folder) Workspace: " + percentage + " AI";

	documentItem.backgroundColor = getDocumentAIPercentage() > 0.3 ? 
		new vscode.ThemeColor('statusBarItem.warningBackground') : ""

	workspaceItem.backgroundColor = getDocumentAIPercentage() > 0.3 ? 
		new vscode.ThemeColor('statusBarItem.warningBackground') : ""
}

function updateStorage(context) {
	context.workspaceState.update("rangeDictionary", rangeDictionary)
}



function deactivate() {}

module.exports = {
	activate,
	deactivate
}
