export interface Component {
    name: string;
    filePath: string;
    connected: Component[];
    routes: string[];
}
