import { baseName, dirName } from '../services/file-service'
import { ListPicker } from './list-picker'

export interface QuickOpenOptions {
  /** Workspace-relative file paths to choose from. */
  listFiles: () => Promise<string[]>
  /** Open the chosen workspace-relative path. */
  openFile: (rel: string) => void
}

/**
 * Quick Open (Ctrl+P): a fuzzy file picker. Single responsibility: fetch the
 * workspace file index and open the chosen one. The list UI is the generic
 * {@link ListPicker}; this class only supplies file-specific behavior.
 */
export class QuickOpen {
  private picker: ListPicker<string>

  constructor(private opts: QuickOpenOptions) {
    this.picker = new ListPicker<string>({
      placeholder: 'Go to file…',
      match: (rel) => rel, // fuzzy over the full path…
      primary: (rel) => baseName(rel), // …but show name + dir
      secondary: (rel) => dirName(rel),
      emptyNoItems: 'No folder open',
      emptyNoMatch: 'No matching files',
      onPick: (rel) => this.opts.openFile(rel)
    })
  }

  async toggle(): Promise<void> {
    if (this.picker.visible) {
      this.picker.close()
      return
    }
    let files: string[]
    try {
      files = await this.opts.listFiles()
    } catch {
      files = []
    }
    this.picker.show(files)
  }
}
